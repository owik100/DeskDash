using System.Globalization;

namespace DeskDash.Modules.Online;

internal static class Rounding
{
    /// <summary>The number with this many digits that count, wherever its point is: 4.15106 and 0.0000123457 for 6.</summary>
    public static double Digits(double value, int digits) =>
        double.Parse(value.ToString("G" + digits, CultureInfo.InvariantCulture), CultureInfo.InvariantCulture);
}
