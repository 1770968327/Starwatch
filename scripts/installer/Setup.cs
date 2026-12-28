using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using Microsoft.Win32;
using Forms = System.Windows.Forms;

// The window is independent of WebView2 so a machine missing the runtime can still show instructions.
internal sealed class Setup
{
    internal readonly Window View;
    readonly TextBox location;
    readonly Button action, cancel, close;
    readonly CheckBox desktop, menu;
    readonly string existing;
    bool busy, complete, needRuntime;
    string destination;
    const string App = "Starwatch.exe";
    internal static readonly string DefaultDir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Starwatch");

    static Stream Resource(string name)
    {
        return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
    }

    static BitmapImage Image(string resource)
    {
        using (var stream = Resource(resource))
        {
            var image = new BitmapImage();
            image.BeginInit();
            image.StreamSource = stream;
            image.CacheOption = BitmapCacheOption.OnLoad;
            image.EndInit();
            image.Freeze();
            return image;
        }
    }

    internal T Find<T>(string name) where T : FrameworkElement { return (T)View.FindName(name); }
    void Text(string name, string text) { Find<TextBlock>(name).Text = text; }
    void Caption(string caption)
    {
        Text("Action", caption);
        AutomationProperties.SetName(action, caption);
    }
    static bool Same(string a, string b) { return String.Equals(a,b,StringComparison.OrdinalIgnoreCase); }
    static bool HasRuntime()
    {
        const string key = @"\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
        foreach (string root in new [] { @"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node", @"HKEY_LOCAL_MACHINE\SOFTWARE", @"HKEY_CURRENT_USER\Software" })
        {
            string pv;
            try { pv = Registry.GetValue(root + key,"pv",null) as string; }
            catch (System.Security.SecurityException) { continue; }
            catch (UnauthorizedAccessException) { continue; }
            if (!String.IsNullOrEmpty(pv) && pv != "0.0.0.0") return true;
        }
        return false;
    }
    static string Installed(string field)
    {
        return Registry.GetValue(@"HKEY_CURRENT_USER\" + Build.Key,field,"") as string ?? "";
    }

    internal Setup()
    {
        using (var stream = Resource("wizard")) View = (Window)XamlReader.Load(stream);
        var work = SystemParameters.WorkArea;
        double scale = Math.Min(1, Math.Min(work.Width / View.Width, work.Height / View.Height));
        if (scale < 1)
        {
            ((FrameworkElement)View.Content).LayoutTransform = new ScaleTransform(scale,scale);
            View.Width *= scale;
            View.Height *= scale;
        }
        var sky = Find<Border>("Sky");
        sky.Background = new ImageBrush(Image("sky")) { Stretch = Stretch.UniformToFill };
        RenderOptions.SetBitmapScalingMode(sky, BitmapScalingMode.HighQuality);
        View.Icon = Find<Image>("Logo").Source = Image("logo");
        Text("Subtitle", String.Join(" ", Build.Subtitle.ToCharArray()));
        Text("Build", "AI 行业阅读器     /     v" + Build.Version + "     /     Windows x64");
        location = Find<TextBox>("Location");
        action = Find<Button>("Install");
        cancel = Find<Button>("Cancel");
        close = Find<Button>("Close");
        desktop = Find<CheckBox>("Desktop");
        menu = Find<CheckBox>("Menu");
        close.Click += delegate { View.Close(); };
        cancel.Click += delegate { View.Close(); };
        View.Closing += (s,e) => { e.Cancel = busy; };
        View.PreviewKeyDown += (s,e) => { if (e.Key == Key.Escape && !busy) View.Close(); };
        Find<Button>("Minimize").Click += delegate { View.WindowState = WindowState.Minimized; };
        sky.MouseLeftButtonDown += (s,e) => { if(e.LeftButton == MouseButtonState.Pressed) View.DragMove(); };
        existing = Installed("InstallLocation");
        var browse = Find<Button>("Browse");
        browse.Click += delegate {
            using (var picker = new Forms.FolderBrowserDialog())
            {
                picker.Description = "选择保存速览的文件夹。将自动创建 Starwatch 子目录。";
                picker.SelectedPath = Directory.Exists(location.Text) ? location.Text : Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                if (picker.ShowDialog() == Forms.DialogResult.OK)
                {
                    string dir = picker.SelectedPath;
                    location.Text = Same(Path.GetFileName(dir),"Starwatch") ? dir : Path.Combine(dir,"Starwatch");
                    location.CaretIndex = location.Text.Length;
                    location.Focus();
                }
            }
        };
        bool upgrade = existing.Length > 0;
        location.Text = upgrade ? existing : DefaultDir;
        location.CaretIndex = location.Text.Length;
        location.IsReadOnly = upgrade;
        browse.IsEnabled = !upgrade;
        Text("Space","预计占用 " + Build.SizeMiB + " MiB");
        if (upgrade)
        {
            Caption(Installed("DisplayVersion") == Build.Version ? "重新安装" : "立即更新");
            Text("Prompt","现有安装位置");
        }
        RefreshHints();
        location.TextChanged += delegate { RefreshHints(); };
        needRuntime = !HasRuntime();
        if (needRuntime) RuntimeWarning();
        action.Click += async delegate {
            if (busy) return;
            if (needRuntime)
            {
                if (!HasRuntime())
                {
                    try { Process.Start("https://developer.microsoft.com/zh-cn/microsoft-edge/webview2/"); }
                    catch { Hint("请从 Microsoft 官网安装 WebView2 后重试。", true); }
                    return;
                }
                needRuntime = false;
                Caption(upgrade ? "立即更新" : "立即安装");
                RefreshHints();
                return;
            }
            if (complete)
            {
                try
                {
                    var file = Path.Combine(destination, App);
                    if (HashFile(file) != Build.AppHash) throw new InvalidDataException();
                    Process.Start(new ProcessStartInfo(file) { WorkingDirectory = destination, UseShellExecute = false });
                    View.Close();
                }
                catch { Text("Description", "未能启动，请在安装目录中检查 Starwatch.exe。"); }
                return;
            }
            await InstallAsync();
        };
    }

    void RuntimeWarning()
    {
        Caption("获取运行时");
        Hint("缺少 WebView2。点击下方按钮前往微软官网下载，装好后再次点击。", true);
    }
    void Hint(string value, bool warning)
    {
        var hint = Find<TextBlock>("Hint");
        hint.Foreground = warning ? new SolidColorBrush(Color.FromRgb(177,43,42)) : (Brush)View.FindResource("Muted");
        hint.Text = value;
    }
    bool ChooseLink(CheckBox box, Environment.SpecialFolder folder)
    {
        string parent = Environment.GetFolderPath(folder);
        string link = Path.Combine(parent,"速览.lnk");
        bool previous = existing.Length > 0 && !File.Exists(link);
        if (previous) link = Path.Combine(parent,"巡星 Starwatch.lnk");
        if (!File.Exists(link)) { box.IsChecked = existing.Length == 0; return true; }
        try
        {
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            if (existing.Length > 0 && Same((string)shell.CreateShortcut(link).TargetPath,Path.Combine(existing,App)))
            { box.IsChecked = true; return true; }
        }
        catch { }
        box.IsChecked = false;
        if (previous) return true; // A foreign legacy link does not occupy the new name.
        box.IsEnabled = false;
        return false;
    }

    bool? linksAvailable;
    void RefreshHints()
    {
        if (needRuntime) { RuntimeWarning(); return; }
        if (!linksAvailable.HasValue)
            linksAvailable = ChooseLink(desktop,Environment.SpecialFolder.DesktopDirectory) & ChooseLink(menu,Environment.SpecialFolder.Programs);
        location.ToolTip = location.Text;
        if (linksAvailable == false) Hint("已保留原有的同名快捷方式，可从安装目录启动速览。",false);
        else if (existing.Length > 0) Hint("更新将保留订阅、收藏和设置。请先按 Ctrl + Q 退出速览。",false);
        else Hint("安装包已包含离线翻译模型和中英文字体。",false);
    }

    static string Hex(byte[] bytes) { return BitConverter.ToString(bytes).Replace("-","").ToLowerInvariant(); }
    static string HashFile(string file)
    {
        using (var stream = File.OpenRead(file))
        using (var hash = SHA256.Create()) return Hex(hash.ComputeHash(stream));
    }

    internal static string Validate(string input, string previous)
    {
        string raw = input.Trim().TrimEnd('\\');
        string bad = "请选择本机的应用子目录，例如 D:\\Apps\\Starwatch。";
        if (raw.Length < 4 || raw.Length > 200 || !Char.IsLetter(raw[0]) || raw[1] != ':' || raw[2] != '\\'
            || raw.IndexOfAny(Path.GetInvalidPathChars()) >= 0 || raw.Substring(2).IndexOfAny(new [] { ':','?','*','/' }) >= 0)
            throw new IOException(bad);
        var dir = Path.GetFullPath(raw);
        if (!Same(dir,raw) || (previous.Length > 0 && !Same(previous,dir))) throw new IOException(bad);
        foreach (string part in dir.Substring(3).Split('\\'))
            if (part.Trim().Length == 0 || part.EndsWith(" ") || part.EndsWith(".")) throw new IOException(bad);
        var drive = new DriveInfo(Path.GetPathRoot(dir));
        if (!drive.IsReady || (drive.DriveType != DriveType.Fixed && drive.DriveType != DriveType.Removable)) throw new IOException(bad);
        var temp = new DriveInfo(Path.GetPathRoot(Path.GetTempPath()));
        long required = (long)Build.SizeMiB * 1024 * 1024;
        if (temp.AvailableFreeSpace < required || drive.AvailableFreeSpace < (Same(temp.Name,drive.Name) ? 2 : 1) * required)
            throw new IOException("安装位置或系统临时目录空间不足，请清理后重试。");
        if (File.Exists(dir)) throw new IOException(bad);
        for (DirectoryInfo item = new DirectoryInfo(dir); item != null; item = item.Parent)
            if (item.Exists && (item.Attributes & FileAttributes.ReparsePoint) != 0) throw new IOException("请选择本机普通文件夹。");
        if (previous.Length == 0 && Directory.Exists(dir) && Directory.GetFileSystemEntries(dir).Length > 0)
            throw new IOException("这个文件夹已有内容，请选择空目录或新建 Starwatch 子目录。");
        foreach (string file in new [] { App, "Uninstall.exe" })
        {
            string target = Path.Combine(dir,file);
            if (Directory.Exists(target) || (File.Exists(target) && (File.GetAttributes(target) & FileAttributes.ReparsePoint) != 0))
                throw new IOException("程序文件位置异常，请检查安装目录。");
            if (File.Exists(target))
            {
                try { using(File.Open(target,FileMode.Open,FileAccess.ReadWrite,FileShare.None)) {} }
                catch (IOException) { throw new IOException("程序正在使用中，请按 Ctrl + Q 完全退出速览后重试。"); }
            }
        }
        return dir;
    }

    internal static void Deploy(string dir, bool desk, bool menu, Action<int,string> report)
    {
        string temp = Path.Combine(Path.GetTempPath(),"Starwatch-" + Guid.NewGuid().ToString("N"));
        string core = Path.Combine(temp,"Installer.exe");
        Directory.CreateDirectory(temp);
        try
        {
            using (var input = Resource("core"))
            using (var output = new FileStream(core,FileMode.CreateNew,FileAccess.Write,FileShare.None))
            {
                var bytes = new byte[512*1024];
                int count;
                while ((count = input.Read(bytes,0,bytes.Length)) > 0)
                {
                    output.Write(bytes,0,count);
                    report((int)(30 * input.Position / input.Length),"正在准备安装文件…");
                }
            }
            report(32,"正在校验安装包…");
            using (var stream = File.Open(core,FileMode.Open,FileAccess.Read,FileShare.Read))
            using (var hash = SHA256.Create())
            {
                if (Hex(hash.ComputeHash(stream)) != Build.CoreHash) throw new InvalidDataException();
                report(40,"正在安装速览及离线翻译模型…");
                var start = new ProcessStartInfo(core, "/S" + (desk ? "" : " /NODESKTOP") + (menu ? "" : " /NOMENU") + " /D=" + dir) {
                    UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = temp
                };
                using (var task = Process.Start(start))
                {
                    while (!task.WaitForExit(90))
                    {
                        var stage = new FileInfo(Path.Combine(dir,".sw-app.new"));
                        try { if (stage.Exists) report(40+(int)Math.Min(46,46*stage.Length/Build.AppBytes),"正在写入应用文件…"); }
                        catch (IOException) {}
                    }
                    if (task.ExitCode != 0) throw new IOException("文件写入失败。请退出速览并检查目录权限和剩余空间。");
                }
            }
            report(92,"正在检查应用和快捷方式…");
            if (!Same(Installed("InstallLocation"),dir) || Installed("DisplayVersion") != Build.Version
                || !File.Exists(Path.Combine(dir,"Uninstall.exe")) || HashFile(Path.Combine(dir,App)) != Build.AppHash)
                throw new InvalidDataException();
            report(100,"安装完成");
        }
        finally
        {
            try { File.Delete(core); Directory.Delete(temp,false); } catch (IOException) {} catch (UnauthorizedAccessException) {}
        }
    }

    internal void State(bool working, bool done)
    {
        busy = working;
        complete = done;
        action.IsEnabled = cancel.IsEnabled = close.IsEnabled = !working;
        Find<StackPanel>("Options").Visibility = working || done ? Visibility.Collapsed : Visibility.Visible;
        var panel = Find<StackPanel>("Status");
        panel.Visibility = working || done ? Visibility.Visible : Visibility.Collapsed;
        Find<Grid>("Track").Visibility = working ? Visibility.Visible : Visibility.Collapsed;
        Find<Border>("Done").Visibility = done ? Visibility.Visible : Visibility.Collapsed;
        if (SystemParameters.ClientAreaAnimation && panel.IsVisible)
            panel.BeginAnimation(UIElement.OpacityProperty,new DoubleAnimation(0,1,TimeSpan.FromMilliseconds(170)));
        if (done)
        {
            Text("Heading","安装完成");
            Text("Description","速览已准备就绪。你可以立即启动，也可以稍后从安装目录打开。");
            Text("Scope","已为当前用户安装");
            View.Title = "速览已安装";
            cancel.Content = "完成";
            Caption("启动速览");
            action.Focus();
        }
        else if (working) { Caption("安装中"); Update(0,"正在准备安装文件…"); }
        else Caption(existing.Length == 0 ? "立即安装" : "重新安装");
    }

    internal void Update(int percent, string text)
    {
        Find<Border>("Progress").Width = 572 * percent / 100.0;
        Text("Heading","正在安装速览   " + percent + "%");
        Text("Description",text);
    }

    internal async Task InstallAsync()
    {
        try
        {
            if (!Same(Installed("InstallLocation"),existing))
                throw new IOException("安装信息已变化，请重新打开安装程序。");
            destination = Validate(location.Text,existing);
            bool desk = desktop.IsChecked == true, start = menu.IsChecked == true;
            State(true,false);
            await Task.Run(() => Deploy(destination,desk,start,(n,text) => {
                View.Dispatcher.InvokeAsync(() => Update(n,text));
            }));
            State(false,true);
        }
        catch (Exception error)
        {
            State(false,false);
            if (error is InvalidDataException) Hint("文件校验失败，请重新下载完整的安装包。",true);
            else if (error is IOException && error.Message.Length <= 68) Hint(error.Message,true);
            else Hint("无法安装，请检查文件夹权限、磁盘空间和文件占用后重试。",true);
        }
    }

    [STAThread]
    public static int Main()
    {
        bool first;
        using (var mutex = new Mutex(true,@"Local\Starwatch.Setup",out first))
        {
            if (!first) { MessageBox.Show("另一个速览安装窗口已打开。","速览"); return 1; }
            try { return new Application().Run(new Setup().View); }
            catch { MessageBox.Show("无法打开安装程序，请重新下载或使用便携版。","速览"); return 2; }
        }
    }
}
