using DeskDash.Core.Platform;
using DeskDash.Server.Controllers;
using DeskDash.Server.Models;
using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace DeskDash.Server.Tests.Controllers
{
    public class SystemControllerTests
    {
        private static readonly SystemMetrics Sample = new(
            CpuUsage: 45.5,
            CpuTemperature: 55.0,
            RamUsage: 60.0,
            RamUsedBytes: 6_000,
            RamTotalBytes: 10_000,
            Gpus: [new GpuMetrics(0, "GPU", Usage: 30.0, Temperature: 50.0)]);

        private readonly Mock<ISystemMetricsSource> _metrics = new();
        private readonly SystemController _controller;

        public SystemControllerTests()
        {
            _controller = new SystemController(_metrics.Object, NullLogger<SystemController>.Instance);
        }

        [Fact]
        public void GetSystemStatus_ReturnsAllValues()
        {
            _metrics.Setup(x => x.Read()).Returns(Sample);

            var result = _controller.GetSystemStatus();

            var status = result.Should().BeOfType<OkObjectResult>().Subject
                .Value.Should().BeOfType<SystemStatusDto>().Subject;
            status.CpuUsage.Should().Be(45.5f);
            status.CpuTemperature.Should().Be(55.0f);
            status.RamUsage.Should().Be(60.0f);
            status.GpuUsage.Should().Be(30.0f);
            status.GpuTemperature.Should().Be(50.0f);
        }

        [Fact]
        public void GetCpuStatus_ReturnsUsageAndTemperature()
        {
            _metrics.Setup(x => x.Read()).Returns(Sample);

            var value = Ok(_controller.GetCpuStatus());

            Prop(value, "usage").Should().Be(45.5f);
            Prop(value, "temperature").Should().Be(55.0f);
            Prop(value, "unit").Should().Be("°C");
        }

        [Fact]
        public void GetRamStatus_ReturnsUsage()
        {
            _metrics.Setup(x => x.Read()).Returns(Sample);

            var value = Ok(_controller.GetRamStatus());

            Prop(value, "usage").Should().Be(60.0f);
            Prop(value, "unit").Should().Be("%");
        }

        [Fact]
        public void GetGpuStatus_ReturnsUsageAndTemperature()
        {
            _metrics.Setup(x => x.Read()).Returns(Sample);

            var value = Ok(_controller.GetGpuStatus());

            Prop(value, "usage").Should().Be(30.0f);
            Prop(value, "temperature").Should().Be(50.0f);
        }

        [Fact]
        public void UnavailableValues_AreSentAsZero()
        {
            _metrics.Setup(x => x.Read()).Returns(new SystemMetrics(null, null, null, null, null, []));

            var status = Ok(_controller.GetSystemStatus()).Should().BeOfType<SystemStatusDto>().Subject;

            status.CpuUsage.Should().Be(0);
            status.CpuTemperature.Should().Be(0);
            status.RamUsage.Should().Be(0);
            status.GpuUsage.Should().Be(0);
            status.GpuTemperature.Should().Be(0);
        }

        [Theory]
        [InlineData(nameof(SystemController.GetSystemStatus))]
        [InlineData(nameof(SystemController.GetCpuStatus))]
        [InlineData(nameof(SystemController.GetRamStatus))]
        [InlineData(nameof(SystemController.GetGpuStatus))]
        public void WhenReadThrows_Returns500(string endpoint)
        {
            _metrics.Setup(x => x.Read()).Throws(new InvalidOperationException("Hardware error"));

            var result = (IActionResult)typeof(SystemController).GetMethod(endpoint)!.Invoke(_controller, null)!;

            result.Should().BeOfType<ObjectResult>()
                .Which.StatusCode.Should().Be(StatusCodes.Status500InternalServerError);
        }

        private static object Ok(IActionResult result) =>
            result.Should().BeOfType<OkObjectResult>().Subject.Value!;

        private static object? Prop(object value, string name) =>
            value.GetType().GetProperty(name)!.GetValue(value);
    }
}
