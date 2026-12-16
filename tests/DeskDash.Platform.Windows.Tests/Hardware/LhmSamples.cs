namespace DeskDash.Platform.Windows.Tests.Hardware
{
    /// <summary>
    /// data.json documents as the LibreHardwareMonitor app (0.9.x) serves them, shortened.
    /// </summary>
    public static class LhmSamples
    {
        /// <summary>
        /// Intel Core i5-13500 with an NVIDIA GPU, on a Polish system: decimal commas, and LibreHardwareMonitor's
        /// duplicated SensorId ("/gpu-nvidia/0/load/3"). The CPU Package (24.0) is the value to pick; the
        /// motherboard (30.0) and the GPU (36.0) also have temperatures, and "Core Max" and
        /// "Distance to TjMax" must not be used.
        /// </summary>
        public const string IntelPolish = """
            {"id":0,"Text":"Sensor","Min":"Min","Value":"Value","Max":"Max","ImageURL":"","Children":[
             {"id":1,"Text":"DESKTOP","Min":"","Value":"","Max":"","ImageURL":"images_icon/computer.png","Children":[
              {"id":2,"Text":"Gigabyte B760 GAMING X DDR4","Min":"","Value":"","Max":"","HardwareId":"/motherboard","ImageURL":"images_icon/mainboard.png","Children":[
               {"id":3,"Text":"ITE IT8689E","Min":"","Value":"","Max":"","HardwareId":"/lpc/it8689e/0","ImageURL":"images_icon/chip.png","Children":[
                {"id":14,"Text":"Temperatures","Min":"","Value":"","Max":"","ImageURL":"images_icon/temperature.png","Children":[
                 {"id":15,"Text":"Temperature #1","Min":"30,0 °C","Value":"30,0 °C","Max":"30,0 °C","SensorId":"/lpc/it8689e/0/temperature/0","Type":"Temperature","RawMin":"30,0 °C","RawValue":"30,0 °C","RawMax":"30,0 °C","ImageURL":"images/transparent.png","Children":[]}]}]}]},
              {"id":30,"Text":"13th Gen Intel Core i5-13500","Min":"","Value":"","Max":"","HardwareId":"/intelcpu/0","ImageURL":"images_icon/cpu.png","Children":[
               {"id":31,"Text":"Powers","Min":"","Value":"","Max":"","ImageURL":"images_icon/power.png","Children":[
                {"id":32,"Text":"CPU Package","Min":"3,1 W","Value":"5,9 W","Max":"64,2 W","SensorId":"/intelcpu/0/power/0","Type":"Power","RawMin":"3,1 W","RawValue":"5,9 W","RawMax":"64,2 W","ImageURL":"images/transparent.png","Children":[]}]},
               {"id":40,"Text":"Temperatures","Min":"","Value":"","Max":"","ImageURL":"images_icon/temperature.png","Children":[
                {"id":41,"Text":"Core Max","Min":"20,0 °C","Value":"22,0 °C","Max":"71,0 °C","SensorId":"/intelcpu/0/temperature/0","Type":"Temperature","RawMin":"20,0 °C","RawValue":"22,0 °C","RawMax":"71,0 °C","ImageURL":"images/transparent.png","Children":[]},
                {"id":42,"Text":"Core Average","Min":"19,0 °C","Value":"20,9 °C","Max":"48,3 °C","SensorId":"/intelcpu/0/temperature/1","Type":"Temperature","RawMin":"19,0 °C","RawValue":"20,9 °C","RawMax":"48,3 °C","ImageURL":"images/transparent.png","Children":[]},
                {"id":43,"Text":"P-Core #1","Min":"20,0 °C","Value":"22,0 °C","Max":"66,0 °C","SensorId":"/intelcpu/0/temperature/2","Type":"Temperature","RawMin":"20,0 °C","RawValue":"22,0 °C","RawMax":"66,0 °C","ImageURL":"images/transparent.png","Children":[]},
                {"id":44,"Text":"E-Core #1","Min":"19,0 °C","Value":"20,0 °C","Max":"51,0 °C","SensorId":"/intelcpu/0/temperature/8","Type":"Temperature","RawMin":"19,0 °C","RawValue":"20,0 °C","RawMax":"51,0 °C","ImageURL":"images/transparent.png","Children":[]},
                {"id":45,"Text":"CPU Package","Min":"22,0 °C","Value":"24,0 °C","Max":"71,0 °C","SensorId":"/intelcpu/0/temperature/16","Type":"Temperature","RawMin":"22,0 °C","RawValue":"24,0 °C","RawMax":"71,0 °C","ImageURL":"images/transparent.png","Children":[]},
                {"id":46,"Text":"P-Core #1 Distance to TjMax","Min":"29,0 °C","Value":"78,0 °C","Max":"80,0 °C","SensorId":"/intelcpu/0/temperature/17","Type":"Temperature","RawMin":"29,0 °C","RawValue":"78,0 °C","RawMax":"80,0 °C","ImageURL":"images/transparent.png","Children":[]}]},
               {"id":50,"Text":"Load","Min":"","Value":"","Max":"","ImageURL":"images_icon/load.png","Children":[
                {"id":51,"Text":"CPU Total","Min":"0,4 %","Value":"4,0 %","Max":"100,0 %","SensorId":"/intelcpu/0/load/0","Type":"Load","RawMin":"0,4 %","RawValue":"4,0 %","RawMax":"100,0 %","ImageURL":"images/transparent.png","Children":[]}]}]},
              {"id":60,"Text":"NVIDIA GeForce RTX 4060","Min":"","Value":"","Max":"","HardwareId":"/gpu-nvidia/0","ImageURL":"images_icon/nvidia.png","Children":[
               {"id":61,"Text":"Temperatures","Min":"","Value":"","Max":"","ImageURL":"images_icon/temperature.png","Children":[
                {"id":62,"Text":"GPU Core","Min":"33,0 °C","Value":"36,0 °C","Max":"52,0 °C","SensorId":"/gpu-nvidia/0/temperature/0","Type":"Temperature","RawMin":"33,0 °C","RawValue":"36,0 °C","RawMax":"52,0 °C","ImageURL":"images/transparent.png","Children":[]}]},
               {"id":63,"Text":"Load","Min":"","Value":"","Max":"","ImageURL":"images_icon/load.png","Children":[
                {"id":64,"Text":"GPU Memory","Min":"12,9 %","Value":"13,5 %","Max":"16,0 %","SensorId":"/gpu-nvidia/0/load/3","Type":"Load","RawMin":"12,9 %","RawValue":"13,5 %","RawMax":"16,0 %","ImageURL":"images/transparent.png","Children":[]},
                {"id":65,"Text":"GPU Bus","Min":"0,0 %","Value":"0,0 %","Max":"4,0 %","SensorId":"/gpu-nvidia/0/load/3","Type":"Load","RawMin":"0,0 %","RawValue":"0,0 %","RawMax":"4,0 %","ImageURL":"images/transparent.png","Children":[]}]}]}]}]}
            """;

        /// <summary>
        /// AMD Ryzen on an English system: decimal dots, no "Package" temperature; "Core (Tctl/Tdie)" is the value to pick.
        /// </summary>
        public const string AmdEnglish = """
            {"id":0,"Text":"Sensor","Min":"Min","Value":"Value","Max":"Max","ImageURL":"","Children":[
             {"id":1,"Text":"DESKTOP","Min":"","Value":"","Max":"","ImageURL":"images_icon/computer.png","Children":[
              {"id":2,"Text":"AMD Ryzen 7 5800X","Min":"","Value":"","Max":"","HardwareId":"/amdcpu/0","ImageURL":"images_icon/cpu.png","Children":[
               {"id":3,"Text":"Temperatures","Min":"","Value":"","Max":"","ImageURL":"images_icon/temperature.png","Children":[
                {"id":4,"Text":"Core (Tctl/Tdie)","Min":"38.5 °C","Value":"61.5 °C","Max":"82.1 °C","SensorId":"/amdcpu/0/temperature/2","Type":"Temperature","RawMin":"38.5 °C","RawValue":"61.5 °C","RawMax":"82.1 °C","ImageURL":"images/transparent.png","Children":[]},
                {"id":5,"Text":"CCD1 (Tdie)","Min":"36.0 °C","Value":"58.0 °C","Max":"79.8 °C","SensorId":"/amdcpu/0/temperature/3","Type":"Temperature","RawMin":"36.0 °C","RawValue":"58.0 °C","RawMax":"79.8 °C","ImageURL":"images/transparent.png","Children":[]}]}]}]}]}
            """;

        /// <summary>
        /// Gigabyte B760 (ITE IT8689E) with generic fan names, two of six spinning, no fan percentages ("-"); a GPU fan
        /// that is not the motherboard's; and the CPU's temperature, so the app works.
        /// </summary>
        public const string BoardFans = """
            {"Text":"Sensor","Children":[
             {"Text":"Gigabyte B760 GAMING X DDR4","HardwareId":"/motherboard","Children":[
              {"Text":"ITE IT8689E","HardwareId":"/lpc/it8689e/0","Children":[
               {"Text":"Fans","Children":[
                {"Text":"Fan #1","Value":"642 RPM","SensorId":"/lpc/it8689e/0/fan/0","Type":"Fan","Children":[]},
                {"Text":"Fan #2","Value":"0 RPM","SensorId":"/lpc/it8689e/0/fan/1","Type":"Fan","Children":[]},
                {"Text":"Fan #5","Value":"696 RPM","SensorId":"/lpc/it8689e/0/fan/4","Type":"Fan","Children":[]},
                {"Text":"Fan #6","Value":"-","SensorId":"/lpc/it8689e/0/fan/5","Type":"Fan","Children":[]}]},
               {"Text":"Controls","Children":[
                {"Text":"Fan #1","Value":"-","SensorId":"/lpc/it8689e/0/control/0","Type":"Control","Children":[]}]}]}]},
             {"Text":"13th Gen Intel Core i5-13500","HardwareId":"/intelcpu/0","Children":[
              {"Text":"CPU Package","Value":"35,0 °C","SensorId":"/intelcpu/0/temperature/16","Type":"Temperature","Children":[]}]},
             {"Text":"NVIDIA GeForce RTX 4060","HardwareId":"/gpu-nvidia/0","Children":[
              {"Text":"GPU Fan","Value":"0 RPM","SensorId":"/gpu-nvidia/0/fan/1","Type":"Fan","Children":[]}]}]}
            """;

        /// <summary>A tree without a CPU temperature: only the GPU and the motherboard have one.</summary>
        public const string WithoutCpuTemperature = """
            {"id":0,"Text":"Sensor","Children":[
             {"id":1,"Text":"DESKTOP","Children":[
              {"id":2,"Text":"ITE IT8689E","HardwareId":"/lpc/it8689e/0","Children":[
               {"id":3,"Text":"Temperature #1","Value":"30,0 °C","SensorId":"/lpc/it8689e/0/temperature/0","Type":"Temperature","Children":[]}]},
              {"id":4,"Text":"13th Gen Intel Core i5-13500","HardwareId":"/intelcpu/0","Children":[
               {"id":5,"Text":"CPU Total","Value":"4,0 %","SensorId":"/intelcpu/0/load/0","Type":"Load","Children":[]}]},
              {"id":6,"Text":"NVIDIA GeForce RTX 4060","HardwareId":"/gpu-nvidia/0","Children":[
               {"id":7,"Text":"GPU Core","Value":"36,0 °C","SensorId":"/gpu-nvidia/0/temperature/0","Type":"Temperature","Children":[]}]}]}]}
            """;
    }
}
