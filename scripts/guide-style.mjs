export const styles = `
:root {
  color-scheme:light dark;
  --accent:#1d52c4;--soft:#eef4ff;--focus:#265ad1;--paper:#fff;--wash:#f6f7f9;
  --ink:#192436;--copy:#344255;--muted:#647085;--line:#e3e7ec;--snippet:#172130;--top:68px;
  font:16px/1.84 "Segoe UI","Microsoft YaHei UI","Microsoft YaHei","PingFang SC",sans-serif;
}
@media(prefers-color-scheme:dark){
 :root{--accent:#a3c2ff;--soft:#1c3156;--focus:#87b2ff;--paper:#141921;--wash:#1d242f;--ink:#f3f7ff;--copy:#d7dfea;--muted:#aab6c7;--line:#303c4c;--snippet:#0b1017}
}
*{box-sizing:border-box}
body,h1,h2,h3,p{margin:0}
body{color:var(--copy);background:var(--paper)}
[hidden]{display:none!important}
::selection{background:#497ce244;color:inherit}
button,input{font:inherit;color:inherit}
button{cursor:pointer;border:0;background:transparent}
button:hover,a:hover{color:var(--accent)}
button:active{transform:translateY(1px)}
:focus-visible{outline:2px solid var(--focus);outline-offset:3px}
a{color:var(--accent);text-underline-offset:4px;text-decoration-thickness:1px}
.skip{position:fixed;z-index:7;left:10px;top:-55px;background:var(--paper);padding:6px 12px}
.skip:focus{top:10px}
header{position:sticky;z-index:4;top:0;background:var(--paper);border-bottom:1px solid var(--line)}
.head,.layout{margin:auto;max-width:1256px;padding:0 44px}
.head,.actions,.brand,#tabs,.bar,#find,dialog form{display:flex;align-items:center}
.head{height:var(--top);gap:32px}
.brand{gap:10px;text-decoration:none;white-space:nowrap;color:var(--ink);font-weight:720;font-size:19px;letter-spacing:-.4px}
.brand img{border-radius:23%;width:32px;height:32px}
.brand span{padding-left:13px;margin-left:4px;border-left:1px solid var(--line);font-size:14px;font-weight:450;line-height:19px;letter-spacing:0;color:var(--muted)}
#tabs{gap:clamp(14px,1.95vw,31px);height:100%;overflow:auto;scrollbar-width:none}
#tabs a{position:relative;flex-shrink:0;display:flex;align-items:center;height:100%;font-size:14px;font-weight:510;color:var(--copy);text-decoration:none}
#tabs a[aria-current],#tabs a:hover{color:var(--accent)}
#tabs a[aria-current]::after{content:"";position:absolute;bottom:0;left:0;right:0;height:3px;border-radius:3px 3px 0 0;background:var(--focus)}
.actions{margin-left:auto;gap:13px;font-size:14px;white-space:nowrap}
#find{border:1px solid var(--line);border-radius:8px;color:var(--muted);background:var(--wash);gap:24px;padding:4px 9px 4px 12px}
#find:hover{color:var(--accent);border-color:var(--accent)}
kbd{font:11px/1.6 "Segoe UI",sans-serif;padding:0 5px;background:var(--paper);border:1px solid var(--line);border-radius:4px}
.layout{display:grid;grid-template-columns:226px minmax(0,810px);gap:clamp(36px,6vw,92px);justify-content:start;align-items:start}
aside{position:sticky;top:calc(var(--top) + 43px);max-height:calc(100dvh - var(--top) - 60px);overflow:auto;font-size:14px;scrollbar-width:thin}
#toc-btn{display:none}
#toc{display:grid;gap:3px}
#toc::before{content:"本页目录";font-size:12px;font-weight:620;margin:0 0 10px 14px;color:var(--muted)}
#toc a,#top{color:var(--muted);text-decoration:none;display:flex;gap:12px;padding:9px 12px;border-radius:8px;align-items:baseline;line-height:1.5}
#toc a span{font-variant-numeric:tabular-nums;font-size:12px}
#toc a[aria-current]{color:var(--accent);background:var(--soft);font-weight:630}
#toc a:hover,#top:hover{color:var(--accent)}
#top{border-top:1px solid var(--line);margin-top:20px;padding:17px 10px 0;border-radius:0;font-size:13px}
main{min-width:0;outline:none!important}
article{padding:41px 0 90px;overflow-wrap:anywhere}
.eyebrow{color:var(--muted);font-size:13px;line-height:22px;font-variant-numeric:tabular-nums}
.eyebrow span{margin:0 5px}
h1,h2,h3,strong,summary,th{color:var(--ink);font-weight:650}
h1{font-size:clamp(27px,2.73vw,38px);line-height:1.34;margin:9px 0 14px;letter-spacing:-.7px;font-weight:730}
h1+p{font-size:17px}
h2{font-size:24px;line-height:1.45;letter-spacing:-.3px;margin:0 0 18px}
h2,details{scroll-margin-top:calc(var(--top) + 30px)}
h3{font-size:18px;margin:26px 0 9px;line-height:1.55}
p{margin:0 0 15px}
section{padding-top:35px;margin-top:39px;border-top:1px solid var(--line)}
section:first-of-type{border:0;padding-top:0;margin-top:34px}
ul,ol{padding:0 0 0 1.55em;margin:14px 0 20px}
li{margin:7px 0;padding-left:4px}
li::marker{font-weight:650;color:var(--accent)}
blockquote{margin:20px 0;padding:14px 18px;border-left:3px solid var(--focus);background:var(--soft);color:var(--ink);border-radius:0 8px 8px 0;font-size:15px}
blockquote code{background:var(--paper);color:var(--accent);font-weight:650}
code{font: .91em/1.6 Consolas,"Cascadia Mono","Microsoft YaHei",monospace;background:var(--wash);color:var(--ink);padding:.1em .33em;border-radius:4px}
.table{max-width:100%;overflow:auto;margin:15px 0 22px;border:1px solid var(--line);border-radius:11px}
table{width:100%;border-spacing:0;border-collapse:collapse;font-size:14px;line-height:1.75}
th,td{vertical-align:top;text-align:left;padding:12px 17px;border-bottom:1px solid var(--line)}
th{background:var(--wash);font-weight:620;color:var(--muted);font-size:13px;padding-block:10px}
td:first-child{color:var(--ink);font-weight:550}
td:first-child,th:first-child{width:27%}
tr:last-child td{border:none}
#guide-1+.table td:first-child,#guide-1+.table th:first-child{width:10%;text-align:center}
#guide section:first-of-type td:first-child,#guide section:first-of-type th:first-child{width:10%;text-align:center}
#guide section:first-of-type td:nth-child(2){width:30%;font-weight:550;color:var(--ink)}
#guide section:first-of-type td:first-child{color:var(--accent);font-weight:650;font-variant-numeric:tabular-nums}
#dev td:first-child{width:36%}
.snippet{border-radius:11px;overflow:hidden;margin:15px 0 22px;color:#f5f7ff;background:var(--snippet)}
.bar{justify-content:space-between;color:#b4c3d4;font-size:13px;padding:9px 18px;border-bottom:1px solid #ffffff20}
.copy{padding:2px 9px;background:#ffffff10;color:#fff;border-radius:6px}
.copy:hover{background:#ffffff1c;color:#ffc1a3}
pre{margin:0;padding:16px 19px;white-space:pre-wrap;word-break:break-word;line-height:1.65;font-size:14px}
pre code{color:inherit;background:none;padding:0;font-size:inherit}
article img{display:block;max-width:100%;border-radius:9px;border:1px solid var(--line);margin:16px auto}
details{padding:12px 0;border-bottom:1px solid var(--line)}
summary{cursor:pointer}
summary:hover{color:var(--accent)}
dialog{width:min(620px,92vw);max-height:80dvh;background:var(--paper);border:1px solid var(--line);color:var(--copy);border-radius:15px;padding:0;box-shadow:0 18px 65px #10182933}
dialog::backdrop{background:#0c142356}
dialog form{gap:12px;border-bottom:1px solid var(--line);padding:12px 15px}
dialog input{width:100%;min-width:0;height:40px;background:var(--wash);border:0;border-radius:7px;padding:8px 14px}
#close{white-space:nowrap;font-size:14px}
#results{max-height:min(54dvh,540px);padding:10px;overflow:auto;overscroll-behavior:contain}
#results a{display:block;padding:9px 12px;color:var(--ink);text-decoration:none;border-radius:7px;font-weight:600}
#results a:hover,#results a:focus{background:var(--wash)}
#results span{font-size:12px;margin-right:13px;color:var(--accent)}
#results small{display:block;color:var(--muted);font-size:13px;font-weight:400;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#note:not(:empty){position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:var(--snippet);color:white;font-size:14px;padding:10px 18px;max-width:88vw;width:max-content;border-radius:8px;box-shadow:0 5px 22px #10182925;z-index:6}
@media(max-width:1100px){
 .head,.layout{padding-inline:30px}
 .head{gap:24px}
 .layout{grid-template-columns:193px minmax(0,1fr);gap:38px}
 .brand span{display:none}
 #find{gap:10px}
 #toc a{padding-inline:9px}
}
@media(max-width:910px){
 :root{--top:101px}
 .head,.layout{padding-inline:22px}
 .head{gap:0;flex-wrap:wrap;align-content:center}
 .brand{height:57px;font-size:17px}
 .brand img{width:28px;height:28px}
 .brand span{display:inline}
 #tabs{order:3;height:44px;width:100%;gap:22px}
 #tabs a{font-size:14px}
 .layout{display:block}
 aside{position:sticky;top:calc(var(--top) + 1px);background:var(--paper);z-index:2;max-height:58dvh;border-bottom:1px solid var(--line)}
 #toc-btn{display:flex;width:100%;align-items:center;justify-content:space-between;text-align:left;padding:9px 0;color:var(--muted);font-size:13px}
 #toc-btn::after{content:"展开";color:var(--accent)}
 #toc-btn[aria-expanded="true"]::after{content:"收起"}
 #toc,#toc::before,#top{display:none}
 #toc.open{display:grid;padding-bottom:12px}
 h2,details{scroll-margin-top:calc(var(--top) + 60px)}
 article{padding-top:25px}
 h2{font-size:22px}
}
@media(max-width:600px){
 :root{font-size:15px;line-height:1.8}
 .head,.layout{padding-inline:18px}
 #find{padding:3px 10px}
 #find kbd{display:none}
 .actions{gap:8px;font-size:13px}
 #tabs{gap:20px}
 .table{border:0;border-radius:0;border-top:1px solid var(--line)}
 table,tbody,tr,td{display:block}
 thead{display:none}
 tr{padding:12px 0;border-bottom:1px solid var(--line)}
 table tbody tr td, #dev table td:first-child,#guide section:first-of-type td:nth-child(2), #guide section:first-of-type td:first-child{border:0;padding:2px 0;text-align:left;width:100%}
 td:first-child{width:100%;font-weight:650}
 #guide section:first-of-type tr{display:grid;grid-template-columns:27px 1fr}
 #guide section:first-of-type td:last-child{grid-column:2}
 pre{font-size:13px;padding:14px}
 h1+p{font-size:16px}
}
@media print{
 :root{color-scheme:light;font-size:10.5pt;line-height:1.65}
 header,aside,button,.skip,dialog,#note{display:none!important}
 .layout{display:block;padding:0}
 article{padding:0}
 h1{font-size:20pt}
 h2,h3{break-after:avoid}
 section{padding-top:12px;margin-top:16px}
 tr,blockquote,.snippet,img{break-inside:avoid}
 .snippet,pre,.bar{color:#172130;background:white}
 .snippet{border:1px solid #ccc}
 .bar{border-bottom:1px solid #ccc}
 .table{overflow:visible}
 th,td{padding:6px}
 body a{text-decoration:none}
 @page{margin:17mm}
}
`
