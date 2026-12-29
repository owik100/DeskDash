using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Agents;
using DeskDash.Core.Runtime;

namespace DeskDash.Modules.Online;

/// <summary>
/// The hook in ~/.claude/settings.json: when Claude Code asks a question or to be allowed something, it also sends it to
/// DeskDash and takes the answer that comes back, if one does before the user answers on the computer.
/// <para>
/// A command with curl, which Windows has, and not a hook of the type "http": that one shows an error in Claude Code each
/// time DeskDash does not run. "exit 0" makes no answer the same as no hook.
/// </para>
/// </summary>
public sealed class ClaudeCodeHook(string folder) : IAgentHook
{
    /// <summary>Where the questions are sent; also how the entry is known as ours.</summary>
    public const string Route = "/api/hooks/claude";

    /// <summary>A web page can't send this header to another address without being allowed to, and it never is.</summary>
    public const string HeaderName = "X-DeskDash-Hook";

    private const string Event = "PermissionRequest";

    /// <summary>Every tool that waits for the user.</summary>
    private const string Matcher = "*";

    /// <summary>How long a question can be answered from a device; on the computer it has no limit.</summary>
    private const int Seconds = 3600;

    // Letters of other alphabets stay as the user wrote them.
    private static readonly JsonSerializerOptions Written = new() { WriteIndented = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public ClaudeCodeHook()
        : this(ClaudeFolder())
    {
    }

    public string Path => System.IO.Path.Combine(folder, "settings.json");

    /// <summary>What was in the file before DeskDash last changed it.</summary>
    public string BackupPath => Path + ".deskdash.bak";

    public static string ClaudeFolder() => Environment.GetEnvironmentVariable("CLAUDE_CONFIG_DIR") is { Length: > 0 } own
        ? own
        : System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".claude");

    public AgentHookState State(int port)
    {
        if (!Directory.Exists(folder))
        {
            return AgentHookState.NotInstalled;
        }

        var settings = Read();
        var ours = Handlers(settings).Where(h => IsOurs(h.Handler)).ToList();
        return ours.Count == 0 ? AgentHookState.Off
            : ours.Count > 1 || ours[0].Matcher != Matcher || !JsonNode.DeepEquals(ours[0].Handler, Handler(port)) ? AgentHookState.Outdated
            : settings["disableAllHooks"] is JsonValue off && off.TryGetValue<bool>(out var blocked) && blocked ? AgentHookState.Blocked
            : AgentHookState.On;
    }

    public void TurnOn(int port)
    {
        if (!Directory.Exists(folder))
        {
            throw new IOException("Claude Code isn't on this PC.");
        }

        var settings = Read();
        RemoveOurs(settings);
        var hooks = Child(settings, "hooks", () => new JsonObject());
        Child(hooks, Event, () => new JsonArray()).Add(new JsonObject { ["matcher"] = Matcher, ["hooks"] = new JsonArray(Handler(port)) });
        Write(settings);
    }

    public void TurnOff()
    {
        var settings = Read();
        if (RemoveOurs(settings))
        {
            Write(settings);
        }
    }

    private static JsonObject Handler(int port) => new()
    {
        ["type"] = "command",
        ["command"] = "cmd.exe",
        ["args"] = new JsonArray(
            "/d",
            "/s",
            "/c",
            $"curl.exe -s -m {Seconds} -H {HeaderName}:1 -H Content-Type:application/json --data-binary @- http://127.0.0.1:{port}{Route} & exit /b 0"),
        ["timeout"] = Seconds + 10,
    };

    private static bool IsOurs(JsonNode? handler) =>
        handler is JsonObject && handler["args"] is JsonArray args && args.Any(a => a is JsonValue v && v.TryGetValue<string>(out var text) && text.Contains(Route, StringComparison.Ordinal));

    private static IEnumerable<(string? Matcher, JsonNode? Handler)> Handlers(JsonObject settings) =>
        settings["hooks"] is JsonObject hooks
            ? hooks.SelectMany(e => e.Value as JsonArray ?? []).OfType<JsonObject>().SelectMany(group =>
                (group["hooks"] as JsonArray ?? []).Select(h => (group["matcher"] is JsonValue matcher && matcher.TryGetValue<string>(out var text) ? text : null, h)))
            : [];

    /// <summary>Takes our entry out, with whatever it leaves empty. False when there was none.</summary>
    private static bool RemoveOurs(JsonObject settings)
    {
        if (settings["hooks"] is not JsonObject hooks)
        {
            return false;
        }

        var found = false;
        foreach (var (name, groups) in hooks.ToList())
        {
            foreach (var group in (groups as JsonArray)?.OfType<JsonObject>().ToList() ?? [])
            {
                var handlers = group["hooks"] as JsonArray;
                var ours = handlers?.Where(IsOurs).ToList() ?? [];
                if (ours.Count == 0)
                {
                    continue;
                }

                found = true;
                ours.ForEach(handler => handlers!.Remove(handler));
                if (handlers!.Count == 0)
                {
                    ((JsonArray)groups!).Remove(group);
                }
            }

            if (found && groups is JsonArray { Count: 0 })
            {
                hooks.Remove(name);
            }
        }

        if (found && hooks.Count == 0)
        {
            settings.Remove("hooks");
        }

        return found;
    }

    private T Child<T>(JsonObject parent, string name, Func<T> empty)
        where T : JsonNode
    {
        if (parent[name] is { } there)
        {
            return there as T ?? throw NotUnderstood(null);
        }

        var added = empty();
        parent[name] = added;
        return added;
    }

    private JsonObject Read()
    {
        try
        {
            var text = File.Exists(Path) ? File.ReadAllText(Path) : "";
            var settings = string.IsNullOrWhiteSpace(text) ? [] : JsonNode.Parse(text) as JsonObject ?? throw NotUnderstood(null);
            // Said twice in the file, a name is found out only when it is looked for.
            _ = (settings["hooks"] as JsonObject)?.Count;
            return settings;
        }
        catch (Exception ex) when (ex is JsonException or ArgumentException)
        {
            throw NotUnderstood(ex);
        }
    }

    private IOException NotUnderstood(Exception? inner) =>
        new($"DeskDash can't read Claude Code's settings, so it left them as they are. Look for a mistake in {Path}.", inner);

    private void Write(JsonObject settings)
    {
        // A file kept elsewhere and linked here stays a link.
        var path = Path;
        if (File.Exists(path))
        {
            path = File.ResolveLinkTarget(path, returnFinalTarget: true)?.FullName ?? path;
            File.Copy(path, BackupPath, overwrite: true);
        }

        var temp = path + ".deskdash.tmp";
        File.WriteAllText(temp, settings.ToJsonString(Written) + Environment.NewLine);
        FileReplace.Move(temp, path);
    }
}
