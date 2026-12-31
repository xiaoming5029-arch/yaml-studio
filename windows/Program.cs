using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.VisualBasic.ApplicationServices;
using Microsoft.Web.WebView2.Core;

[assembly: AssemblyTitle("foolish")]
[assembly: AssemblyProduct("foolish")]

internal static class Program
{
    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();

    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            if (args.Length == 1 && (args[0] == "--register" || args[0] == "--unregister"))
            {
                if (args[0] == "--register") Association.Register();
                else Association.Unregister();
                return 0;
            }
            Prepare();
            new EditorApplication().Run(Array.ConvertAll(args, Path.GetFullPath));
            return 0;
        }
        catch (Exception e)
        {
            MessageBox.Show(e.Message, "foolish", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    internal static void Prepare()
    {
        AppDomain.CurrentDomain.AssemblyResolve += (sender, eventArgs) =>
        {
            string name = new AssemblyName(eventArgs.Name).Name;
            if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
            using (var stream = Resource(name + ".dll"))
            using (var reader = new BinaryReader(stream))
                return Assembly.Load(reader.ReadBytes((int)stream.Length));
        };
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        LoadRuntime();
    }

    internal static readonly string Data = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "YamlStudio");

    internal static Stream Resource(string name)
    {
        return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
    }

    // The native WebView2 loader needs a real filesystem path.
    static void LoadRuntime()
    {
        using (var stream = Resource("WebView2Loader.dll"))
        {
            string dir = Path.Combine(Data, typeof(CoreWebView2Environment).Assembly.GetName().Version.ToString());
            Directory.CreateDirectory(dir);
            string loader = Path.Combine(dir, "WebView2Loader.dll");
            if (!File.Exists(loader))
            {
                using (var file = File.Create(loader)) stream.CopyTo(file);
            }
            CoreWebView2Environment.SetLoaderDllFolderPath(dir);
        }
    }
}

// Explorer starts a process for each double-click. Forward its paths to the existing window.
internal sealed class EditorApplication : WindowsFormsApplicationBase
{
    internal EditorApplication() { IsSingleInstance = true; }

    protected override void OnCreateMainForm()
    {
        MainForm = new Studio();
        ((Studio)MainForm).OpenFiles(CommandLineArgs);
    }

    protected override void OnStartupNextInstance(StartupNextInstanceEventArgs e)
    {
        ((Studio)MainForm).OpenFiles(e.CommandLine);
        e.BringToForeground = true;
        base.OnStartupNextInstance(e);
    }
}

internal static class Association
{
    const string ProgId = "YamlStudio.Document";
    const string Classes = @"Software\Classes\";
    const string Caps = @"Software\YamlStudio\Capabilities";
    const string Registered = @"Software\RegisteredApplications";
    const string CommandKey = Classes + ProgId + @"\shell\open\command";
    static readonly string Command = "\"" + Application.ExecutablePath + "\" \"%1\"";
    static readonly string[] Extensions = { ".yaml", ".yml", ".json", ".txt" };

    [DllImport("shell32.dll")]
    static extern void SHChangeNotify(int eventId, uint flags, IntPtr item1, IntPtr item2);

    internal static void Register()
    {
        var user = Registry.CurrentUser;
        user.CreateSubKey(Classes + ProgId).SetValue("", "foolish");
        user.CreateSubKey(Classes + ProgId + @"\DefaultIcon").SetValue("", "\"" + Application.ExecutablePath + "\",0");
        user.CreateSubKey(CommandKey).SetValue("", Command);
        user.CreateSubKey(Caps).SetValue("ApplicationName", "foolish");
        user.CreateSubKey(Caps).SetValue("ApplicationDescription", "本地 YAML、JSON 和纯文本多标签编辑器");
        using (var registered = user.CreateSubKey(Registered))
        {
            registered.DeleteValue("YAML Studio", false);
            registered.SetValue("foolish", Caps);
        }
        foreach (var ext in Extensions)
        {
            user.CreateSubKey(Caps + @"\FileAssociations").SetValue(ext, ProgId);
            user.CreateSubKey(Classes + ext + @"\OpenWithProgids").SetValue(ProgId, new byte[0], RegistryValueKind.None);
        }
        SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
    }

    internal static void Unregister()
    {
        var user = Registry.CurrentUser;
        // A portable copy may have taken over the registration.
        using (var command = user.OpenSubKey(CommandKey))
            if (command == null || !Command.Equals(command.GetValue("") as string, StringComparison.OrdinalIgnoreCase)) return;
        foreach (var ext in Extensions)
        {
            using (var choices = user.OpenSubKey(Classes + ext + @"\OpenWithProgids", true))
                if (choices != null) choices.DeleteValue(ProgId, false);
            // Version 1.0 also wrote the legacy default value.
            using (var key = user.OpenSubKey(Classes + ext, true))
                if (key != null && ProgId.Equals(key.GetValue(""))) key.DeleteValue("");
        }
        using (var registered = user.OpenSubKey(Registered, true))
            if (registered != null) registered.DeleteValue("foolish", false);
        user.DeleteSubKeyTree(Caps, false);
        user.DeleteSubKeyTree(Classes + ProgId, false);
        SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
    }

    internal static void Settings()
    {
        Register();
        Process.Start("ms-settings:defaultapps?registeredAppUser=foolish");
    }
}
