using System;
using System.Drawing;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class Studio : Form
{
    const string Preferences = @"HKEY_CURRENT_USER\Software\YamlStudio";
    const string Filter = "YAML 文件 (*.yaml;*.yml)|*.yaml;*.yml|所有文件 (*.*)|*.*";
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
    internal readonly WebView2 View = new WebView2 { Dock = DockStyle.Fill };
    readonly string initialFile;
    string currentFile;

    internal Studio(string file)
    {
        initialFile = file;
        Text = "YAML Studio";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(720, 480);
        Size = new Size(1360, 900);
        Controls.Add(View);
        FormClosing += (sender, e) =>
        {
            if (Text.StartsWith("* ") && MessageBox.Show(this, "修改尚未保存，确定放弃修改并关闭吗？",
                    "YAML Studio", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
                e.Cancel = true;
        };
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Data, "WebView"));
            await View.EnsureCoreWebView2Async(env);
            var core = View.CoreWebView2;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.ContextMenuRequested += (s, args) =>
            {
                var items = args.MenuItems;
                for (int i = items.Count - 1; i >= 0; --i)
                {
                    switch (items[i].Name)
                    {
                        case "undo": case "redo": case "cut": case "copy": case "paste": case "selectAll": break;
                        default: items.RemoveAt(i); break;
                    }
                }
                args.Handled = items.Count == 0;
            };
            core.Settings.IsStatusBarEnabled = false;
            core.DocumentTitleChanged += delegate { Text = core.DocumentTitle; };
            core.WebMessageReceived += Receive;
            bool firstNavigation = true;
            core.NavigationStarting += (s, args) =>
            {
                args.Cancel = !firstNavigation;
                firstNavigation = false;
            };
            core.NewWindowRequested += (s, args) => args.Handled = true;
            using (var reader = new StreamReader(Program.Resource("editor.html")))
                core.NavigateToString(reader.ReadToEnd());
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, "启动失败，请检查 Microsoft Edge WebView2 运行时。\n" + ex.Message, "YAML Studio");
            Close();
        }
    }

    public sealed class Request
    {
        public string action { get; set; }
        public string name { get; set; }
        public string text { get; set; }
        public int size { get; set; }
    }

    void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        var message = json.Deserialize<Request>(args.WebMessageAsJson);
        var drop = message.action == "drop" ? ((CoreWebView2File)args.AdditionalObjects[0]).Path : null;
        // Native file dialogs must run outside WebView2's event callback.
        BeginInvoke(new Action(() =>
        {
            try
            {
                switch (message.action)
                {
                    case "ready":
                        var size = Registry.GetValue(Preferences, "FontSize", null);
                        if (size is int) Send(new { action = "fontSize", size });
                        if (initialFile != null) LoadFile(initialFile);
                        break;
                    case "fontSize": Registry.SetValue(Preferences, "FontSize", message.size); break;
                    case "copy":
                        Clipboard.SetText(message.text);
                        Send(new { action = "copied" });
                        break;
                    case "drop": LoadFile(drop); break;
                    case "open":
                        using (var dialog = new OpenFileDialog { Filter = Filter })
                            if (dialog.ShowDialog(this) == DialogResult.OK) LoadFile(dialog.FileName);
                        break;
                    case "save":
                    case "saveAs": SaveFile(message); break;
                    case "associate": Association.Settings(); break;
                }
            }
            catch (Exception ex) { Send(new { action = "error", message = ex.Message }); }
        }));
    }

    void Send(object message)
    {
        View.CoreWebView2.PostWebMessageAsJson(json.Serialize(message));
    }

    void LoadFile(string file)
    {
        var path = Path.GetFullPath(file);
        string text;
        try { text = Utf8.GetString(File.ReadAllBytes(path)); }
        catch (DecoderFallbackException) { throw new InvalidDataException("请使用 UTF-8 编码的 YAML 文件。"); }
        currentFile = path;
        Send(new { action = "load", path, name = Path.GetFileName(path), text });
    }

    void SaveFile(Request message)
    {
        var path = currentFile;
        if (message.action == "saveAs" || path == null)
        {
            using (var dialog = new SaveFileDialog { Filter = Filter, FileName = message.name, DefaultExt = "yaml" })
            {
                if (dialog.ShowDialog(this) != DialogResult.OK)
                {
                    Send(new { action = "cancel" });
                    return;
                }
                path = dialog.FileName;
            }
        }
        string temp = Path.Combine(Path.GetDirectoryName(path), Path.GetRandomFileName());
        try
        {
            File.WriteAllText(temp, message.text, Utf8);
            if (File.Exists(path)) File.Replace(temp, path, null);
            else File.Move(temp, path);
        }
        finally { File.Delete(temp); }
        currentFile = path;
        Send(new { action = "saved", path, name = Path.GetFileName(path) });
    }
}
