namespace DeskDash.Core.Dashboards;

/// <summary>
/// A screen a dashboard is made for. Every page fills exactly one screen, without scrolling, so the profile gives the
/// orientation and the grid the screen is divided into.
/// </summary>
/// <param name="Landscape">The client shows the dashboard turned sideways.</param>
public sealed record DashboardProfile(string Name, int Columns, int Rows, bool Landscape);

/// <summary>The profiles clients know. A dashboard with another profile must give its own columns and rows.</summary>
public static class DashboardProfiles
{
    public const string PhonePortrait = "phone-portrait";
    public const string PhoneLandscape = "phone-landscape";

    public static readonly DashboardProfile Portrait = new(PhonePortrait, Columns: 4, Rows: 8, Landscape: false);
    public static readonly DashboardProfile Landscape = new(PhoneLandscape, Columns: 8, Rows: 4, Landscape: true);

    public static IReadOnlyList<DashboardProfile> All { get; } = [Portrait, Landscape];

    public static DashboardProfile? Find(string? name) => All.FirstOrDefault(p => p.Name == name);

    /// <summary>
    /// The dashboard with the columns and rows it leaves out (0) taken from its profile. An unknown profile fills
    /// nothing, so <see cref="DashboardRules"/> reports the missing grid.
    /// </summary>
    public static Dashboard WithGrid(Dashboard dashboard)
    {
        if ((dashboard.Columns != 0 && dashboard.Rows != 0) || Find(dashboard.Profile) is not { } profile)
        {
            return dashboard;
        }

        return dashboard with
        {
            Columns = dashboard.Columns == 0 ? profile.Columns : dashboard.Columns,
            Rows = dashboard.Rows == 0 ? profile.Rows : dashboard.Rows,
        };
    }
}
