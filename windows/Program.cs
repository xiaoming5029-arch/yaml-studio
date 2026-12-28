using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;

[assembly: AssemblyTitle("YAML Studio")]
[assembly: AssemblyProduct("YAML Studio")]
[assembly: AssemblyVersion("1.0.0.0")]

internal static class Program
{
    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();

    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            if (args.Length == 1 && args[0] == "--register")
            {
                Association.Register();
                return 0;
            }
            Prepare();
            Application.Run(new Studio(args.Length == 0 ? null : args[0]));
            return 0;
        }
        catch (Exception e)
        {
            MessageBox.Show(e.Message, "YAML Studio", MessageBoxButtons.OK, MessageBoxIcon.Error);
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

internal static class Association
{
    const string ProgId = "YamlStudio.Document";

    [DllImport("shell32.dll")]
    static extern void SHChangeNotify(int eventId, uint flags, IntPtr item1, IntPtr item2);

    internal static void Register()
    {
        string exe = Application.ExecutablePath;
        const string classes = @"Software\Classes\";
        const string caps = @"Software\YamlStudio\Capabilities";
        var user = Registry.CurrentUser;
        user.CreateSubKey(classes + ProgId).SetValue("", "YAML Studio");
        user.CreateSubKey(classes + ProgId + @"\DefaultIcon").SetValue("", "\"" + exe + "\",0");
        user.CreateSubKey(classes + ProgId + @"\shell\open\command").SetValue("", "\"" + exe + "\" \"%1\"");
        user.CreateSubKey(caps).SetValue("ApplicationName", "YAML Studio");
        user.CreateSubKey(caps).SetValue("ApplicationDescription", "本地 YAML 编辑器和树形查看器");
        user.CreateSubKey(@"Software\RegisteredApplications").SetValue("YAML Studio", caps);
        foreach (var ext in new[] { ".yaml", ".yml" })
        {
            user.CreateSubKey(caps + @"\FileAssociations").SetValue(ext, ProgId);
            user.CreateSubKey(classes + ext + @"\OpenWithProgids").SetValue(ProgId, new byte[0], RegistryValueKind.None);
            user.CreateSubKey(classes + ext).SetValue("", ProgId);
        }
        SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
    }

    internal static void Settings()
    {
        Register();
        Process.Start("ms-settings:defaultapps?registeredAppUser=YAML%20Studio");
    }
}
