using DeskDash.Core.Data;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Data
{
    public class DataKeysTests
    {
        [Theory]
        [InlineData("cpu.usage")]
        [InlineData("gpu.0.temp")]
        [InlineData("ai.claude-code.cost")]
        [InlineData("weather.krakow.temp_min")]
        [InlineData("ram")]
        public void ValidKeys(string key) => DataKeys.IsValidKey(key).Should().BeTrue();

        [Theory]
        [InlineData("")]
        [InlineData(null)]
        [InlineData("CPU.usage")]
        [InlineData("cpu..usage")]
        [InlineData(".cpu")]
        [InlineData("cpu.")]
        [InlineData("cpu usage")]
        [InlineData("cpu/usage")]
        [InlineData("cpu.-usage")]
        [InlineData("cpu.*")]
        public void InvalidKeys(string? key) => DataKeys.IsValidKey(key).Should().BeFalse();

        [Theory]
        [InlineData("*")]
        [InlineData("audio.*")]
        [InlineData("gpu.0.*")]
        [InlineData("cpu.usage")]
        public void ValidPatterns(string pattern) => DataKeys.IsValidPattern(pattern).Should().BeTrue();

        [Theory]
        [InlineData("audio*")]
        [InlineData("*.usage")]
        [InlineData("audio.*.volume")]
        [InlineData(".*")]
        [InlineData("audio.**")]
        public void InvalidPatterns(string pattern) => DataKeys.IsValidPattern(pattern).Should().BeFalse();

        [Theory]
        [InlineData("*", "cpu.usage", true)]
        [InlineData("cpu.usage", "cpu.usage", true)]
        [InlineData("cpu.usage", "cpu.temp", false)]
        [InlineData("audio.*", "audio.volume", true)]
        [InlineData("weather.*", "weather.krakow.temp", true)]
        [InlineData("audio.*", "audiox.volume", false)]
        [InlineData("audio.*", "audio", false)]
        [InlineData("gpu.1.*", "gpu.10.usage", false)]
        public void Matches(string pattern, string key, bool expected) =>
            DataKeys.Matches(pattern, key).Should().Be(expected);

        [Theory]
        [InlineData("audio.device", "audio.device.name", true)]
        [InlineData("audio.device.name", "audio.device", true)]
        [InlineData("audio.device", "audio.devices", false)]
        [InlineData("cpu.usage", "cpu.usage", false)]
        public void Overlap(string a, string b, bool expected) => DataKeys.Overlap(a, b).Should().Be(expected);
    }
}
