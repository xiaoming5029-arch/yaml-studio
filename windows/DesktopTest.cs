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
                await WaitFor(window, "document.querySelector('#indent').textContent === '4 空格' && document.querySelector('.indent-guide') !== null");
                await CheckSelection(window);
                await CheckFontSize(window, file);
                await CheckFolding(window);
                await window.View.ExecuteScriptAsync(@"
                    document.querySelector('#indent').click();
                    window.dispatchEvent(new KeyboardEvent('keydown',{key:'f',shiftKey:true,altKey:true}));
                    window.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true}));");
                await WaitFor(window, "document.querySelector('#toast').textContent.startsWith('已保存')");
                var saved = Encoding.UTF8.GetString(File.ReadAllBytes(file));
                if (saved != "\uFEFF# 测试\r\nserver:\r\n  port: 8080 # keep\r\n") throw new Exception("Unexpected content: " + saved);
                Console.WriteLine("PASS: Windows single editor, indentation guides, formatting, Ctrl+S, UTF-8 BOM and CRLF");
                await CheckTabs(window, file);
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
        Console.WriteLine("PASS: source fold and unfold");
    }

    static async Task CheckTabs(Studio window, string yaml)
    {
        string folder = Directory.CreateDirectory(Path.Combine(Path.GetDirectoryName(yaml), Guid.NewGuid().ToString())).FullName;
        string json = Path.Combine(folder, "config.json");
        string text = Path.Combine(folder, "notes.txt");
        File.WriteAllText(json, "{\"id\":900719925474099312345}");
        File.WriteAllText(text, "not: [valid");
        window.OpenFiles(new[] { json, text });
        await WaitFor(window, "document.querySelectorAll('.tab').length === 3 && document.querySelector('#type').textContent === 'TXT'");
        await WaitFor(window, "document.querySelector('#format').hidden && document.querySelector('#problem').hidden && document.querySelector('#status').textContent === '纯文本'");
        await window.View.ExecuteScriptAsync(@"
            document.querySelector('.cm-content').focus();
            document.execCommand('insertText', false, '测试 ');
        ");
        await WaitFor(window, "document.querySelector('.tab.dirty[data-type=TXT]') != null");
        window.OpenFiles(new[] { json });
        await WaitFor(window, "document.querySelectorAll('.tab').length === 3 && document.querySelector('#type').textContent === 'JSON' && document.title.startsWith('* ')");
        await window.View.ExecuteScriptAsync(@"
            document.querySelector('#format').click();
            document.querySelector('#save').click();
            document.querySelector('.tab[data-type=TXT] [role=tab]').click();");
        await WaitFor(window, "document.querySelector('#toast').textContent === '已保存 config.json' && document.querySelector('#name').textContent === 'notes.txt'");
        if (File.ReadAllText(json) != "{\n  \"id\": 900719925474099312345\n}" || File.ReadAllText(text) != "not: [valid")
            throw new Exception("JSON formatting or tab save routing failed");
        await window.View.ExecuteScriptAsync("document.querySelector('#save').click()");
        await WaitFor(window, "document.querySelector('#toast').textContent === '已保存 notes.txt' && !document.querySelector('.dirty')");
        if (File.ReadAllText(text) != "测试 not: [valid") throw new Exception("Text save failed");
        await window.View.ExecuteScriptAsync(@"
            document.querySelector('.tab[data-type=TXT] .close').click();
            document.querySelector('#undo').click();");
        await WaitFor(window, "document.querySelector('.tab.dirty[data-type=JSON]') && document.querySelector('.cm-line').textContent.includes('900719925474099312345')");
        await window.View.ExecuteScriptAsync("document.querySelector('#redo').click()");
        await WaitFor(window, "!document.querySelector('.dirty')");
        if (!File.ReadAllText(yaml).Contains("port: 8080 # keep")) throw new Exception("YAML overwritten");
        await window.View.ExecuteScriptAsync("document.querySelector('nav button').click()");
        await WaitFor(window, "document.querySelector('#menu').matches(':popover-open')");
        await window.View.ExecuteScriptAsync("document.querySelector('#menu button:nth-child(2)').click()");
        await WaitFor(window, "document.querySelector('#name').textContent === '未命名.json'");
        await window.View.ExecuteScriptAsync(@"
            const count = document.querySelectorAll('.tab').length;
            for (let i = 0; i < count; i++) {
                document.querySelector('.tab[data-active=true] .close').click();
            }
            document.querySelector('#new').click();");
        await WaitFor(window, "document.querySelectorAll('.tab').length === 2 && document.querySelector('#name').textContent === '未命名 2.yaml'");
        await window.View.ExecuteScriptAsync("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',ctrlKey:true}))");
        await WaitFor(window, "document.querySelector('#name').textContent === '未命名.yaml'");
        File.Delete(json);
        File.Delete(text);
        Directory.Delete(folder);
        Console.WriteLine("PASS: multiple tabs, duplicate open, plain text, independent undo, JSON precision, native save routing and new file menu");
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
        await WaitFor(window, font + ".fontSize === '16px'");
        using (var reopened = new Studio(file) { Opacity = 0, ShowInTaskbar = false })
        {
            reopened.Show();
            await WaitFor(reopened, "document.querySelector('#name')?.textContent.startsWith('中文') && " + font + ".fontSize === '16px'");
            await reopened.View.ExecuteScriptAsync("window.dispatchEvent(new KeyboardEvent('keydown',{key:'0',ctrlKey:true}))");
            await WaitFor(reopened, font + ".fontSize === '15px'");
        }
        Console.WriteLine("PASS: Consolas, Ctrl+wheel, reopening a file and Ctrl+0 reset");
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
