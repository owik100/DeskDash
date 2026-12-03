namespace DeskDash.Platform.Windows.Tests
{
    /// <summary>
    /// Tests marked with <c>[Trait("Category", "Hardware")]</c> read real sensors and audio devices.
    /// They run locally and are skipped on CI runners (which set the CI variable and have no audio devices or GPU).
    /// Run only them: <c>dotnet test --project tests/DeskDash.Platform.Windows.Tests --filter-trait "Category=Hardware"</c>.
    /// </summary>
    public static class HardwareEnvironment
    {
        public const string SkipReason = "Hardware test; skipped on CI";

        public static bool IsCi => !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("CI"));
    }
}
