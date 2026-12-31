using System;
using System.Collections.Generic;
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
    const string Filter = "YAML 文件 (*.yaml;*.yml)|*.yaml;*.yml|JSON 文件 (*.json)|*.json|文本文件 (*.txt)|*.txt|所有文件 (*.*)|*.*";
    const string OpenFilter = "支持的文件|*.yaml;*.yml;*.json;*.txt|" + Filter;
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
    internal readonly WebView2 View = new WebView2 { Dock = DockStyle.Fill };
    readonly HashSet<string> opened = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    readonly List<string> pending = new List<string>();
    bool ready;

    internal Studio(params string[] files)
    {
        pending.AddRange(files);
        Text = "foolish";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(720, 480);
        Size = new Size(1360, 900);
        Controls.Add(View);
        FormClosing += (sender, e) =>
        {
            if (Text.StartsWith("* ") && MessageBox.Show(this, "有文件尚未保存，确定放弃所有未保存的修改并关闭吗？",
                    "foolish", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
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
            MessageBox.Show(this, "启动失败，请检查 Microsoft Edge WebView2 运行时。\n" + ex.Message, "foolish");
            Close();
        }
    }

    public sealed class Request
    {
        public string action { get; set; }
        public string name { get; set; }
        public string path { get; set; }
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
                        ready = true;
                        OpenFiles(pending);
                        pending.Clear();
                        break;
                    case "fontSize": Registry.SetValue(Preferences, "FontSize", message.size); break;
                    case "copy":
                        Clipboard.SetText(message.text);
                        Send(new { action = "copied" });
                        break;
                    case "drop": LoadFile(drop); break;
                    case "close": opened.Remove(message.path); break;
                    case "open":
                        using (var dialog = new OpenFileDialog { Filter = OpenFilter, Multiselect = true })
                            if (dialog.ShowDialog(this) == DialogResult.OK) OpenFiles(dialog.FileNames);
                        break;
                    case "save":
                    case "saveAs": SaveFile(message); break;
                    case "associate": Association.Settings(); break;
                }
            }
            catch (Exception ex)
            {
                bool save = message.action == "save" || message.action == "saveAs";
                Send(new { action = save ? "saveError" : "error", message = ex.Message });
            }
        }));
    }

    void Send(object message)
    {
        View.CoreWebView2.PostWebMessageAsJson(json.Serialize(message));
    }

    internal void OpenFiles(IEnumerable<string> files)
    {
        if (!ready) { pending.AddRange(files); return; }
        foreach (string file in files)
        {
            try { LoadFile(file); }
            catch (Exception ex) { Send(new { action = "error", message = Path.GetFileName(file) + " · " + ex.Message }); }
        }
    }

    void LoadFile(string file)
    {
        var path = Path.GetFullPath(file);
        if (opened.Contains(path))
        {
            Send(new { action = "load", path });
            return;
        }
        string text;
        try { text = Utf8.GetString(File.ReadAllBytes(path)); }
        catch (DecoderFallbackException) { throw new InvalidDataException("请使用 UTF-8 编码的文本文件。"); }
        opened.Add(path);
        Send(new { action = "load", path, name = Path.GetFileName(path), text });
    }

    void SaveFile(Request message)
    {
        var path = message.path;
        if (message.action == "save" && !opened.Contains(path))
            throw new InvalidOperationException("文件没有打开，请使用另存为。");
        if (message.action == "saveAs")
        {
            var ext = Path.GetExtension(message.name).ToLowerInvariant();
            int index = ext == ".json" ? 2 : ext == ".txt" ? 3 : ext == ".yml" || ext == ".yaml" ? 1 : 4;
            using (var dialog = new SaveFileDialog { Filter = Filter, FilterIndex = index, FileName = message.name,
                InitialDirectory = String.IsNullOrEmpty(path) ? "" : Path.GetDirectoryName(path) })
            {
                if (dialog.ShowDialog(this) != DialogResult.OK)
                {
                    Send(new { action = "cancel" });
                    return;
                }
                path = dialog.FileName;
                if (opened.Contains(path) && !String.Equals(path, message.path, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException("该文件已在另一标签中打开，请选择其他文件名。");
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
        opened.Remove(message.path);
        opened.Add(path);
        Send(new { action = "saved", path, name = Path.GetFileName(path) });
    }
}
