using System.Globalization;
using System.Text;

namespace DeskDash.Core.Agents;

/// <summary>
/// What an AI program wants to do and waits to be allowed. Its ask has one question, answered with <see cref="Allow"/> or
/// <see cref="Deny"/>; deny is the No of the program's own window.
/// </summary>
/// <param name="What">All of it, such as the whole command: nobody can allow what they were not shown.</param>
/// <param name="Why">What the program says about it.</param>
public sealed record AgentAskPermission(string What, string? Why)
{
    public const string Allow = "Allow";
    public const string Deny = "Deny";

    /// <summary>More than this nobody reads on a phone: it is left to the PC, never cut.</summary>
    public const int Longest = 20_000;

    public static IReadOnlyList<AgentAskQuestion> Question(string title) => [new(title, null, false, [new(Allow, null), new(Deny, null)])];

    /// <summary>Null when there is nothing to show or too much of it.</summary>
    public static AgentAskPermission? Of(string? what, string? why) =>
        string.IsNullOrWhiteSpace(what) || what.Length > Longest || why?.Length > Longest ? null : new(Visible(what.Trim('\r', '\n')), string.IsNullOrWhiteSpace(why) ? null : Visible(why.Trim()));

    public static bool IsAllowed(IReadOnlyList<IReadOnlyList<string>> answers) => answers is [[Allow]];

    /// <summary>Characters that show nothing, or turn the order of the others around, are written out: they could hide a part.</summary>
    private static string Visible(string text)
    {
        var shown = new StringBuilder(text.Length);
        foreach (var c in text.Replace("\r\n", "\n"))
        {
            if (c is '\n' or '\t' || char.GetUnicodeCategory(c) is not (UnicodeCategory.Control or UnicodeCategory.Format or UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator))
            {
                shown.Append(c);
            }
            else
            {
                shown.Append(CultureInfo.InvariantCulture, $"\\u{(int)c:x4}");
            }
        }

        return shown.ToString();
    }
}
