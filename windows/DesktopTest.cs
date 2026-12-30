using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal static class DesktopTest
{
    [STAThread]
    static int Main()
    {
        Program.Prepare();
        return Run();
    }

    static int Run()
    {
        string file = Path.GetFullPath(@".build\中文 config " + Guid.NewGuid() + ".yml");
        File.WriteAllText(file, "# 测试\r\nserver:\r\n    port: 8080 # keep\r\n", new UTF8Encoding(true));
        var window = new Studio(file) { Opacity = 0, ShowInTaskbar = false };
        int exit = 1;
        window.Shown += async delegate
        {
            try
            {
                await WaitFor(window, "document.querySelector('#name')?.textContent.startsWith('中文')");
                await WaitFor(window, "document.querySelector('#source').offsetWidth > 0 && document.querySelector('#structure').offsetWidth === 0");
                await WaitFor(window, "document.querySelector('#indent').textContent === '4 空格' && document.querySelector('.indent-guide') !== null");
                await CheckSelection(window);
                await window.View.ExecuteScriptAsync("document.querySelector('nav button[data-mode=split]').click()");
                await WaitFor(window, "document.querySelector('#structure').offsetWidth > 0 && document.querySelector('#source').offsetWidth > 0");
                await CheckFontSize(window, file);
                await CheckFolding(window);
                await window.View.ExecuteScriptAsync(@"
                    document.querySelector('.row.number [title=编辑值]').click();
                    document.querySelector('#entry').value='9090';
                    document.querySelector('dialog form').requestSubmit();
                    document.querySelector('#indent').click();
                    window.dispatchEvent(new KeyboardEvent('keydown',{key:'f',shiftKey:true,altKey:true}));
                    window.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true}));");
                await WaitFor(window, "document.querySelector('#toast').textContent.startsWith('已保存')");
                var saved = Encoding.UTF8.GetString(File.ReadAllBytes(file));
                if (saved != "\uFEFF# 测试\r\nserver:\r\n  port: 9090 # keep\r\n") throw new Exception("Unexpected content: " + saved);
                Console.WriteLine("PASS: Windows source view on open, split view, indentation guides, tree edit, formatting, Ctrl+S, UTF-8 BOM and CRLF");
                exit = 0;
            }
            catch (Exception ex) { Console.Error.WriteLine(ex); }
            finally { Application.ExitThread(); }
        };
        Application.Run(window);
        window.Dispose();
        File.Delete(file);
        return exit;
    }

    static async Task CheckFolding(Studio window)
    {
        await WaitFor(window, "document.querySelector('.cm-foldGutter span[title=折叠行]') != null");
        const string clickArrow = @"(() => {
            const arrow = [...document.querySelectorAll('.cm-foldGutter span')].find(el => getComputedStyle(el).visibility === 'visible');
            const rect = arrow.getBoundingClientRect();
            arrow.dispatchEvent(new MouseEvent('click', {bubbles:true, clientX:rect.left + rect.width/2, clientY:rect.top + rect.height/2}));
        })()";
        await window.View.ExecuteScriptAsync(clickArrow);
        await WaitFor(window, "document.querySelector('.cm-foldPlaceholder') != null");
        await window.View.ExecuteScriptAsync(clickArrow);
        await WaitFor(window, "document.querySelector('.cm-foldPlaceholder') === null");
        await window.View.ExecuteScriptAsync("document.querySelector('.row.number .label').click()");
        const string synced = "document.querySelector('.row.number.selected') != null && document.querySelector('.cm-activeLine')?.textContent.includes('port:')";
        await WaitFor(window, synced);
        const string toggle = "document.querySelector('.row.map [aria-expanded]').click()";
        await window.View.ExecuteScriptAsync(toggle);
        await WaitFor(window, "document.querySelector('.row.map.selected .count')?.textContent === '1' && !document.querySelector('.row.number')");
        await window.View.ExecuteScriptAsync(toggle);
        await WaitFor(window, synced + " && !document.querySelector('.count')");
        Console.WriteLine("PASS: source folding, tree counts and synchronized selection after reopening a branch");
    }

    static async Task CheckSelection(Studio window)
    {
        var json = new JavaScriptSerializer();
        var points = json.Deserialize<int[]>(await window.View.ExecuteScriptAsync(@"
            (() => {
                const line = document.querySelectorAll('.cm-line')[1];
                const range = document.createRange();
                range.selectNodeContents(line);
                const rect = range.getBoundingClientRect();
                const x = i => Math.round(rect.left + i * rect.width / line.textContent.length);
                return [Math.round(rect.top + rect.height / 2), x(1), x(5), x(4), x(2)];
            })()"));
        Func<string, int, Task<string>> mouse = (type, x) =>
            window.View.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",
                json.Serialize(new { type, x, y = points[0], button = "left",
                    buttons = type == "mouseReleased" ? 0 : 1, clickCount = 1 }));
        await mouse("mousePressed", points[1]);
        await mouse("mouseMoved", points[2]);
        await mouse("mouseReleased", points[2]);
        await WaitFor(window, "getSelection().toString() === 'erve' && document.querySelector('.cm-selectionBackground')?.offsetWidth > 0");
        await mouse("mousePressed", points[3]);
        await mouse("mouseMoved", points[4]);
        await mouse("mouseReleased", points[4]);
        await WaitFor(window, "getSelection().toString() === 'rv' && document.querySelector('#copy').title === '复制选中内容'");
        Console.WriteLine("PASS: partial word drag and reverse re-selection inside the previous selection");

        // Keep the developer's system clipboard untouched during local builds.
        if (Environment.GetEnvironmentVariable("RUNNER_ENVIRONMENT") != "github-hosted") return;
        await window.View.ExecuteScriptAsync("document.querySelector('#copy').click()");
        await WaitFor(window, "document.querySelector('#toast').textContent.startsWith('已复制')");
        if (Clipboard.GetText() != "rv") throw new Exception("Toolbar did not copy just the selected text");
        Console.WriteLine("PASS: selection-only clipboard copy");
    }

    static async Task CheckFontSize(Studio window, string file)
    {
        const string font = "getComputedStyle(document.querySelector('.cm-scroller'))";
        await WaitFor(window, font + ".fontFamily.startsWith('Consolas')");
        await window.View.ExecuteScriptAsync(@"
            window.dispatchEvent(new KeyboardEvent('keydown',{key:'0',ctrlKey:true}));
            document.querySelector('.cm-content').dispatchEvent(
                new WheelEvent('wheel',{ctrlKey:true,deltaY:-120,cancelable:true,bubbles:true}));");
        await WaitFor(window, font + ".fontSize === '16px' && getComputedStyle(document.querySelector('.row .label')).fontSize === '16px'");
        using (var reopened = new Studio(file) { Opacity = 0, ShowInTaskbar = false })
        {
            reopened.Show();
            await WaitFor(reopened, "document.querySelector('#name')?.textContent.startsWith('中文') && " + font + ".fontSize === '16px'");
            await reopened.View.ExecuteScriptAsync("window.dispatchEvent(new KeyboardEvent('keydown',{key:'0',ctrlKey:true}))");
            await WaitFor(reopened, font + ".fontSize === '15px'");
        }
        Console.WriteLine("PASS: Consolas, Ctrl+wheel, synchronized font sizes, reopening a file and Ctrl+0 reset");
    }

    static async Task WaitFor(Studio window, string condition)
    {
        for (int i = 0; i < 150; ++i)
        {
            await Task.Delay(100);
            if (window.View.CoreWebView2 != null && await window.View.ExecuteScriptAsync(condition) == "true") return;
        }
        string state = window.View.CoreWebView2 == null ? "WebView not initialized"
            : await window.View.ExecuteScriptAsync("[location.protocol,document.title,document.body?.innerText.slice(0,250)]");
        throw new TimeoutException("Timed out: " + condition + " / " + state);
    }
}
