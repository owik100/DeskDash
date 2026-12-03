using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Platform.Fake;
using DeskDash.Server.Controllers;
using DeskDash.Server.Models;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Server.Tests.Controllers
{
    public class SystemControllerTests
    {
        private readonly FakeSystemMetricsSource _source = new(TimeProvider.System)
        {
            Fixed = new SystemMetrics(
                CpuUsage: 45.5,
                CpuTemperature: 55.0,
                RamUsage: 60.0,
                RamUsedBytes: 6_000,
                RamTotalBytes: 10_000,
                Gpus: [new GpuMetrics(0, "GPU", Usage: 30.0, Temperature: 50.0)]),
        };

        private readonly DataStore _store = new(TimeProvider.System);
        private readonly SystemMetricsProvider _provider;
        private readonly SystemController _controller;

        public SystemControllerTests()
        {
            _provider = new SystemMetricsProvider(_source);
            _store.Register(_provider.Keys);
            _controller = new SystemController(_store, NullLogger<SystemController>.Instance);
        }

        [Fact]
        public void GetSystemStatus_ReturnsValuesFromTheStore()
        {
            _provider.Collect(_store);

            var status = Ok(_controller.GetSystemStatus()).Should().BeOfType<SystemStatusDto>().Subject;

            status.CpuUsage.Should().Be(45.5f);
            status.CpuTemperature.Should().Be(55.0f);
            status.RamUsage.Should().Be(60.0f);
            status.GpuUsage.Should().Be(30.0f);
            status.GpuTemperature.Should().Be(50.0f);
        }

        [Fact]
        public void GetSystemStatus_BeforeFirstCollection_ReturnsZeros()
        {
            var status = Ok(_controller.GetSystemStatus()).Should().BeOfType<SystemStatusDto>().Subject;

            status.CpuUsage.Should().Be(0);
            status.GpuUsage.Should().Be(0);
        }

        [Fact]
        public void GetCpuStatus_ReturnsUsageAndTemperature()
        {
            _provider.Collect(_store);

            var value = Ok(_controller.GetCpuStatus());

            Prop(value, "usage").Should().Be(45.5f);
            Prop(value, "temperature").Should().Be(55.0f);
            Prop(value, "unit").Should().Be("°C");
        }

        [Fact]
        public void GetRamStatus_ReturnsUsage()
        {
            _provider.Collect(_store);

            var value = Ok(_controller.GetRamStatus());

            Prop(value, "usage").Should().Be(60.0f);
            Prop(value, "unit").Should().Be("%");
        }

        [Fact]
        public void GetGpuStatus_ReturnsUsageAndTemperature()
        {
            _provider.Collect(_store);

            var value = Ok(_controller.GetGpuStatus());

            Prop(value, "usage").Should().Be(30.0f);
            Prop(value, "temperature").Should().Be(50.0f);
        }

        private static object Ok(IActionResult result) =>
            result.Should().BeOfType<OkObjectResult>().Subject.Value!;

        private static object? Prop(object value, string name) =>
            value.GetType().GetProperty(name)!.GetValue(value);
    }
}
