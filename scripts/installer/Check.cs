// Test-only entry point. The NSIS test build redirects both shortcuts and
// its uninstall record, and never writes to the user's real Programs folder.
using System;
using System.IO;
using System.Diagnostics;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Microsoft.Win32;

internal static class Check
{
    static void Require(bool ok, string name)
    {
        if (!ok) throw new InvalidOperationException("Failed " + name);
        Console.WriteLine("PASS " + name);
    }
    static void Shot(Setup view, string root, string name, double scale)
    {
        var panel = (FrameworkElement)view.View.Content;
        panel.Measure(new Size(680,524));
        panel.Arrange(new Rect(0,0,680,524));
        panel.UpdateLayout();
        var bmp = new RenderTargetBitmap((int)(680*scale),(int)(524*scale),96*scale,96*scale,PixelFormats.Pbgra32);
        bmp.Render(panel);
        var png = new PngBitmapEncoder();
        png.Frames.Add(BitmapFrame.Create(bmp));
        using (var f = File.Create(Path.Combine(root, name + ".png"))) png.Save(f);
    }
    static string Target(string file)
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        return (string)shell.CreateShortcut(file).TargetPath;
    }
    static void ExpectError(Action fn,string title)
    {
        bool rejected=false;
        try { fn(); } catch(IOException) { rejected=true; }
        Require(rejected,title);
    }
    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            string root = Path.GetFullPath(args[0]);
            string id = Path.GetFileName(root).Substring("setup-test-".Length);
            Require(id.Length==20 && Build.Key == @"Software\Starwatch-Installer-QA-"+id,"isolated build");
            string dir = Path.Combine(root,"程序 测试","Starwatch");
            string app = Path.Combine(dir,"Starwatch.exe");
            string un = Path.Combine(dir,"Uninstall.exe");
            string desktop = Path.Combine(dir,"桌面.lnk"), menu = Path.Combine(dir,"菜单.lnk");
            Require(!Directory.Exists(dir) && Registry.CurrentUser.OpenSubKey(Build.Key)==null,"clean start");
            var ui = new Setup();
            Require(ui.View.Title=="安装速览","new application name");
            Require(ui.Find<TextBlock>("Subtitle").Text=="B L I N K","English subtitle");
            var location = ui.Find<TextBox>("Location");
            Require(location.Text == Setup.DefaultDir,"per-user location");
            location.Text = @"D:\Applications\Starwatch";
            foreach (string n in new [] {"Menu","Desktop"})
            {
                var box = ui.Find<CheckBox>(n);
                box.IsEnabled = true;
                box.IsChecked = true;
            }
            ui.Find<TextBlock>("Hint").Text="安装包已包含离线翻译模型和中英文字体。";
            Shot(ui,root,"welcome",1);
            Shot(ui,root,"welcome-hidpi",1.5);
            ui.State(true,false);
            ui.Update(63,"正在写入应用文件…");
            Shot(ui,root,"progress",1);
            ui.State(false,false);
            ExpectError(()=>Setup.Validate(Path.GetPathRoot(root),""),"reject drive root");
            ExpectError(()=>Setup.Validate(root,""),"protect nonempty directory");
            ExpectError(()=>Setup.Validate(Path.Combine(root,new string('x',205)),""),"reject excessive path length");
            location.Text=dir;
            SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext());
            var op=ui.InstallAsync();
            var loop=new DispatcherFrame();
            op.GetAwaiter().OnCompleted(()=>ui.View.Dispatcher.InvokeAsync(()=>loop.Continue=false));
            Dispatcher.PushFrame(loop);
            op.GetAwaiter().GetResult();
            if (!File.Exists(app)) Console.Error.WriteLine(ui.Find<TextBlock>("Hint").Text);
            Require(File.Exists(app) && new FileInfo(app).Length==Build.AppBytes && File.Exists(un),"installed application and uninstaller");
            Require(ui.Find<TextBlock>("Action").Text=="启动速览","wizard completed");
            Shot(ui,root,"finished",1);
            Require(Target(desktop)==app && Target(menu)==app,"shortcut targets");
            string key=@"HKEY_CURRENT_USER\"+Build.Key;
            Require((string)Registry.GetValue(key,"UninstallString","")=="\""+un+"\"","registered uninstaller");
            Require((string)Registry.GetValue(key,"DisplayVersion","")==Build.Version,"registered version");
            Require((string)Registry.GetValue(key,"DisplayName","")=="速览","registered display name");
            Console.WriteLine("New version verified on disk");
            string extra=Path.Combine(dir,"keep.txt");
            File.WriteAllText(extra,"keep");
            using (var reg = Registry.CurrentUser.OpenSubKey(Build.Key,true)) reg.SetValue("DisplayVersion","3.1.1");
            var second = new Setup();
            Require(second.Find<TextBox>("Location").IsReadOnly && second.Find<TextBox>("Location").Text==dir
                && second.Find<TextBlock>("Action").Text=="立即更新","upgrade reuses existing directory");
            using (var file=File.Open(app,FileMode.Open,FileAccess.Read,FileShare.None))
            {
                ExpectError(()=>Setup.Validate(dir,dir),"busy application");
                ExpectError(()=>Setup.Deploy(dir,true,true,(n,t)=>{}),"blocked replacement rolls back");
            }
            Require(File.Exists(app) && File.Exists(un),"previous files retained");
            string oldDesktop=Path.Combine(dir,"旧桌面.lnk"), oldMenu=Path.Combine(dir,"旧菜单.lnk");
            File.Move(desktop,oldDesktop);
            File.Move(menu,oldMenu);
            Setup.Deploy(Setup.Validate(dir,dir),false,true,(n,t)=>{});
            Require(!File.Exists(desktop) && Target(menu)==app,"upgrade with one shortcut");
            Require(!File.Exists(oldDesktop) && !File.Exists(oldMenu),"migrate owned legacy links");
            Require(File.ReadAllText(extra)=="keep","preserve unrelated content");
            Setup.Deploy(dir,true,true,(n,t)=>{});
            Require(Target(desktop)==app,"repair installation");
            dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            dynamic changed=shell.CreateShortcut(desktop);
            changed.TargetPath=extra;
            changed.Save();
            File.Copy(desktop,oldDesktop);
            Setup.Deploy(dir,true,true,(n,t)=>{});
            Require(Target(desktop)==extra && Target(oldDesktop)==extra,"protect unrelated shortcuts on upgrade");
            using(var process=Process.Start(new ProcessStartInfo(un,"/S") { UseShellExecute=false,WorkingDirectory=root,CreateNoWindow=true }))
            {
                if (!process.WaitForExit(30000)) throw new TimeoutException("Uninstaller did not exit");
                Require(process.ExitCode==0,"uninstall returned successfully");
            }
            for(int i=0;i<180 && (File.Exists(un) || File.Exists(app));i++) Thread.Sleep(100);
            Require(!File.Exists(app) && !File.Exists(un) && !File.Exists(menu),"remove app and owned links");
            Require(Registry.CurrentUser.OpenSubKey(Build.Key)==null,"remove install record");
            Require(Target(desktop)==extra && File.ReadAllText(extra)=="keep","preserve changed link and unrelated data");
            Require(Target(oldDesktop)==extra,"preserve unrelated legacy link");
            ui.View.Close();
            second.View.Close();
            Console.WriteLine("Installer verified in "+root);
            return 0;
        }
        catch (Exception e) { Console.Error.WriteLine(e); return 1; }
    }
}
