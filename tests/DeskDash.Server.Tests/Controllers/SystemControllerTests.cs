using DeskDash.Server.Controllers;
using DeskDash.Core.Models;
using DeskDash.Core.Services;
using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using Moq;
using Xunit;

namespace DeskDash.Server.Tests.Controllers
{
    public class SystemControllerTests
    {
        private readonly Mock<ISystemMonitorService> _mockSystemMonitor;
        private readonly Mock<ILogger<SystemController>> _mockLogger;
        private readonly SystemController _controller;

        public SystemControllerTests()
        {
            _mockSystemMonitor = new Mock<ISystemMonitorService>();
            _mockLogger = new Mock<ILogger<SystemController>>();
            _controller = new SystemController(_mockSystemMonitor.Object, _mockLogger.Object);
        }

        #region GetSystemStatus Tests

        [Fact]
        public void GetSystemStatus_ReturnsOkResult_WithSystemStatus()
        {
            // Arrange
            var expectedStatus = new SystemStatusDto
            {
                CpuUsage = 45.5f,
                RamUsage = 60.0f,
                CpuTemperature = 55.0f,
                GpuUsage = 30.0f,
                GpuTemperature = 50.0f,
                Timestamp = DateTime.UtcNow
            };
            _mockSystemMonitor.Setup(x => x.GetSystemStatus()).Returns(expectedStatus);

            // Act
            var result = _controller.GetSystemStatus();

            // Assert
            var okResult = result.Should().BeOfType<OkObjectResult>().Subject;
            var actualStatus = okResult.Value.Should().BeOfType<SystemStatusDto>().Subject;
            actualStatus.CpuUsage.Should().Be(45.5f);
            actualStatus.RamUsage.Should().Be(60.0f);
            actualStatus.CpuTemperature.Should().Be(55.0f);
            actualStatus.GpuUsage.Should().Be(30.0f);
            actualStatus.GpuTemperature.Should().Be(50.0f);
        }

        [Fact]
        public void GetSystemStatus_WhenServiceThrows_Returns500()
        {
            // Arrange
            _mockSystemMonitor.Setup(x => x.GetSystemStatus()).Throws(new Exception("Hardware error"));

            // Act
            var result = _controller.GetSystemStatus();

            // Assert
            var statusResult = result.Should().BeOfType<ObjectResult>().Subject;
            statusResult.StatusCode.Should().Be(StatusCodes.Status500InternalServerError);
        }

        #endregion

        #region GetCpuStatus Tests

        [Fact]
        public void GetCpuStatus_ReturnsOkResult_WithCpuData()
        {
            // Arrange
            var status = new SystemStatusDto
            {
                CpuUsage = 75.5f,
                CpuTemperature = 65.0f,
                Timestamp = DateTime.UtcNow
            };
            _mockSystemMonitor.Setup(x => x.GetSystemStatus()).Returns(status);

            // Act
            var result = _controller.GetCpuStatus();

            // Assert
            var okResult = result.Should().BeOfType<OkObjectResult>().Subject;
            okResult.Value.Should().NotBeNull();
        }

        [Fact]
        public void GetCpuStatus_WhenServiceThrows_Returns500()
        {
            // Arrange
            _mockSystemMonitor.Setup(x => x.GetSystemStatus()).Throws(new Exception("CPU error"));

            // Act
            var result = _controller.GetCpuStatus();

            // Assert
            var statusResult = result.Should().BeOfType<ObjectResult>().Subject;
            statusResult.StatusCode.Should().Be(StatusCodes.Status500InternalServerError);
        }

        #endregion

        #region GetRamStatus Tests

        [Fact]
        public void GetRamStatus_ReturnsOkResult_WithRamData()
        {
            // Arrange
            var status = new SystemStatusDto
            {
                RamUsage = 80.0f,
                Timestamp = DateTime.UtcNow
            };
            _mockSystemMonitor.Setup(x => x.GetSystemStatus()).Returns(status);

            // Act
            var result = _controller.GetRamStatus();

            // Assert
            var okResult = result.Should().BeOfType<OkObjectResult>().Subject;
            okResult.Value.Should().NotBeNull();
        }

        [Fact]
        public void GetRamStatus_WhenServiceThrows_Returns500()
        {
            // Arrange
            _mockSystemMonitor.Setup(x => x.GetSystemStatus()).Throws(new Exception("RAM error"));

            // Act
            var result = _controller.GetRamStatus();

            // Assert
            var statusResult = result.Should().BeOfType<ObjectResult>().Subject;
            statusResult.StatusCode.Should().Be(StatusCodes.Status500InternalServerError);
        }

        #endregion

        #region GetGpuStatus Tests

        [Fact]
        public void GetGpuStatus_ReturnsOkResult_WithGpuData()
        {
            // Arrange
            var status = new SystemStatusDto
            {
                GpuUsage = 90.0f,
                GpuTemperature = 70.0f,
                Timestamp = DateTime.UtcNow
            };
            _mockSystemMonitor.Setup(x => x.GetSystemStatus()).Returns(status);

            // Act
            var result = _controller.GetGpuStatus();

            // Assert
            var okResult = result.Should().BeOfType<OkObjectResult>().Subject;
            okResult.Value.Should().NotBeNull();
        }

        [Fact]
        public void GetGpuStatus_WhenServiceThrows_Returns500()
        {
            // Arrange
            _mockSystemMonitor.Setup(x => x.GetSystemStatus()).Throws(new Exception("GPU error"));

            // Act
            var result = _controller.GetGpuStatus();

            // Assert
            var statusResult = result.Should().BeOfType<ObjectResult>().Subject;
            statusResult.StatusCode.Should().Be(StatusCodes.Status500InternalServerError);
        }

        #endregion

        #region Edge Cases

        [Fact]
        public void GetSystemStatus_WithZeroValues_ReturnsValidResponse()
        {
            // Arrange
            var status = new SystemStatusDto
            {
                CpuUsage = 0f,
                RamUsage = 0f,
                CpuTemperature = 0f,
                GpuUsage = 0f,
                GpuTemperature = 0f,
                Timestamp = DateTime.UtcNow
            };
            _mockSystemMonitor.Setup(x => x.GetSystemStatus()).Returns(status);

            // Act
            var result = _controller.GetSystemStatus();

            // Assert
            var okResult = result.Should().BeOfType<OkObjectResult>().Subject;
            var actualStatus = okResult.Value.Should().BeOfType<SystemStatusDto>().Subject;
            actualStatus.CpuUsage.Should().Be(0f);
        }

        [Fact]
        public void GetSystemStatus_WithMaxValues_ReturnsValidResponse()
        {
            // Arrange
            var status = new SystemStatusDto
            {
                CpuUsage = 100f,
                RamUsage = 100f,
                CpuTemperature = 100f,
                GpuUsage = 100f,
                GpuTemperature = 100f,
                Timestamp = DateTime.UtcNow
            };
            _mockSystemMonitor.Setup(x => x.GetSystemStatus()).Returns(status);

            // Act
            var result = _controller.GetSystemStatus();

            // Assert
            var okResult = result.Should().BeOfType<OkObjectResult>().Subject;
            var actualStatus = okResult.Value.Should().BeOfType<SystemStatusDto>().Subject;
            actualStatus.CpuUsage.Should().Be(100f);
        }

        #endregion
    }
}
