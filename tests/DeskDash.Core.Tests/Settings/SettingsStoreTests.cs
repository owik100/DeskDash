using System.Text.Json.Nodes;
using DeskDash.Core.Settings;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Settings
{
    public sealed class SettingsStoreTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly SettingsStore _store;

        public SettingsStoreTests()
        {
            _store = new SettingsStore(Path.Combine(_folder, "settings.json"));
        }

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        [Fact]
        public void Read_WithoutAFile_IsEmpty()
        {
            _store.Read().Should().BeEmpty();
            File.Exists(_store.Path).Should().BeFalse("reading creates nothing");
        }

        [Fact]
        public void Update_CreatesTheFileAndFolder()
        {
            _store.Update(s => s["Server"] = new JsonObject { ["Port"] = 6000 });

            JsonNode.Parse(File.ReadAllText(_store.Path))!["Server"]!["Port"]!.GetValue<int>().Should().Be(6000);
        }

        [Fact]
        public void Update_KeepsFieldsItDidNotTouch()
        {
            Directory.CreateDirectory(_folder);
            File.WriteAllText(_store.Path, """{ "Server": { "Port": 6000, "AllowLan": false }, "Unknown": [1, 2] }""");

            _store.Update(s => s["Server"]!["Port"] = 7000);

            _store.Read().ToJsonString().Should().Be("""{"Server":{"Port":7000,"AllowLan":false},"Unknown":[1,2]}""");
        }

        [Fact]
        public void Update_LeavesNoTemporaryFile()
        {
            _store.Update(s => s["a"] = 1);
            _store.Update(s => s["a"] = 2);

            Directory.GetFiles(_folder).Select(Path.GetFileName).Should().Equal("settings.json");
        }

        [Fact]
        public void Read_AllowsCommentsAndTrailingCommas()
        {
            Directory.CreateDirectory(_folder);
            File.WriteAllText(_store.Path, """
                {
                  // set by hand
                  "Server": { "Port": 6000, },
                }
                """);

            _store.Read()["Server"]!["Port"]!.GetValue<int>().Should().Be(6000);
        }

        [Fact]
        public void Update_OnABrokenFile_ThrowsAndLeavesTheFileAsItIs()
        {
            Directory.CreateDirectory(_folder);
            File.WriteAllText(_store.Path, """{ "Server": { "Port": 60""");

            var act = () => _store.Update(s => s["a"] = 1);

            act.Should().Throw<InvalidDataException>().WithMessage("*settings.json is not valid JSON*");
            File.ReadAllText(_store.Path).Should().Be("""{ "Server": { "Port": 60""");
        }

        [Fact]
        public void Read_NotAnObject_SaysWhatIsWrong()
        {
            Directory.CreateDirectory(_folder);
            File.WriteAllText(_store.Path, "[1, 2]");

            var act = () => _store.Read();

            act.Should().Throw<InvalidDataException>().WithMessage("*must hold a JSON object*");
        }

        [Fact]
        public void Update_ConcurrentChanges_AllLand()
        {
            Parallel.For(0, 20, _ => _store.Update(s => s["count"] = (s["count"]?.GetValue<int>() ?? 0) + 1));

            _store.Read()["count"]!.GetValue<int>().Should().Be(20);
        }
    }
}
