using DeskDash.Platform.Windows.Hardware;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Hardware
{
    public class PdhQueryTests
    {
        [Fact]
        public async Task Value_OfTheCpu_IsAPercentage()
        {
            using var query = PdhQuery.TryOpen(@"\Processor(_Total)\% Processor Time");
            query.Should().NotBeNull();

            await Task.Delay(500, TestContext.Current.CancellationToken);

            query!.Collect().Should().BeTrue();
            query.Value(0).Should().NotBeNull().And.BeInRange(0, 100);
        }

        [Fact]
        public void TryOpen_ACounterThatDoesNotExist_IsNull()
        {
            PdhQuery.TryOpen(@"\Processor(_Total)\% Processor Time", @"\DeskDash Nothing(*)\Nothing").Should().BeNull();
        }

        [Fact]
        public void AfterDispose_ThereIsNothingToRead()
        {
            var query = PdhQuery.TryOpen(@"\Processor(_Total)\% Processor Time")!;
            query.Dispose();
            query.Dispose();

            query.Collect().Should().BeFalse();
            query.Value(0).Should().BeNull();
            query.Instances(0).Should().BeEmpty();
        }
    }
}
