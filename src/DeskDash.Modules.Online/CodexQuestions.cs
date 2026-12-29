using System.Text.Encodings.Web;
using System.Text.Json;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <param name="Index">Its place in the message.</param>
/// <param name="Options">Null when the answer is to be written.</param>
public sealed record CodexQuestion(int Index, string Title, IReadOnlyList<string>? Options);

/// <summary>What one message of Codex asks, without what is answered already.</summary>
public sealed record CodexAskingMessage(string ItemId, long? AtMs, IReadOnlyList<CodexQuestion> Questions);

/// <summary>
/// Questions that do not hold Codex up (its tool request_user_input_async): it asks in a message with a field for them and
/// goes on or ends its turn. The answer is a message of the user in a form of its own, which says which question it answers;
/// Codex's own windows send the same and take the question away when they see it.
/// </summary>
public static class CodexQuestions
{
    private const string Tool = "request_user_input_async";
    private const string Start = "<send_user_message_question_reply>";
    private const string End = "</send_user_message_question_reply>";

    /// <summary>As Codex cuts it: enough to tell which question it was.</summary>
    private const int TitleLength = 512;

    private static readonly JsonSerializerOptions Readable = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>What is still asked, the oldest first. A message of the user that is no such answer settles all before it.</summary>
    /// <param name="items">The last items of a thread, the newest first.</param>
    public static IReadOnlyList<CodexAskingMessage> Unanswered(IEnumerable<JsonElement> items)
    {
        var answered = new HashSet<string>();
        var asking = new List<CodexAskingMessage>();
        foreach (var entry in items)
        {
            if (Object(entry, "item") is not { } item)
            {
                continue;
            }

            if (Text(item, "type") == "userMessage")
            {
                if (AnsweredBy(item) is not { } ids)
                {
                    break;
                }

                answered.UnionWith(ids);
            }
            else if (Text(item, "type") == "agentMessage" && Text(item, "id") is { } id && item.TryGetProperty("questions", out var questions) && questions.ValueKind == JsonValueKind.Array)
            {
                var open = questions.EnumerateArray()
                    .Select((question, index) => (Title: Text(question, "title"), Question: question, Index: index))
                    .Where(q => q.Title is not null && !answered.Contains(IdOf(id, q.Index)) && !answered.Contains(id))
                    .Select(q => new CodexQuestion(q.Index, q.Title!, Options(q.Question)))
                    .ToList();
                if (open.Count > 0)
                {
                    asking.Add(new CodexAskingMessage(id, (long?)Number(item, "completedAtMs"), open));
                }
            }
        }

        asking.Reverse();
        return asking;
    }

    /// <summary>The user's message that answers these questions.</summary>
    public static string Reply(string itemId, IEnumerable<(CodexQuestion Question, string Answer)> answers)
    {
        var entries = answers.Select(a => new
        {
            answer = a.Answer,
            question = (a.Question.Title.Length > TitleLength ? a.Question.Title[..TitleLength] : a.Question.Title).ReplaceLineEndings(" "),
            questionItemId = IdOf(itemId, a.Question.Index),
        });
        // Codex looks for $skill and @plugin in the plain text of a message: these words are its own, not the user's.
        var json = JsonSerializer.Serialize(entries, Readable).Replace("$", @"\u0024", StringComparison.Ordinal).Replace("@", @"\u0040", StringComparison.Ordinal);
        return $"{Start}\n{json}\n{End}";
    }

    private static string IdOf(string itemId, int index) => JsonSerializer.Serialize(new object[] { Tool, itemId, index }, Readable);

    /// <summary>The ids of the questions this message answers; null when it is a message like any other.</summary>
    private static List<string>? AnsweredBy(JsonElement message)
    {
        if (!message.TryGetProperty("content", out var content) || content.ValueKind != JsonValueKind.Array
            || content.EnumerateArray().Select(c => Text(c, "text")?.Trim()).FirstOrDefault(t => t is not null) is not { } text
            || text.IndexOf(Start, StringComparison.Ordinal) is var start && start < 0 || !text.EndsWith(End, StringComparison.Ordinal))
        {
            return null;
        }

        try
        {
            using var document = JsonDocument.Parse(text[(start + Start.Length)..^End.Length]);
            var root = document.RootElement;
            return [.. (root.ValueKind == JsonValueKind.Array ? root.EnumerateArray().AsEnumerable() : [root]).Select(r => Text(r, "questionItemId")).OfType<string>()];
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static List<string>? Options(JsonElement question) => question.TryGetProperty("options", out var options) && options.ValueKind == JsonValueKind.Array
        ? [.. options.EnumerateArray().Where(o => o.ValueKind == JsonValueKind.String).Select(o => o.GetString()!)]
        : null;
}
