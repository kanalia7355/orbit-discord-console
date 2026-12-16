// Minimal test host. Generates a synthetic WAV using the same public surface as the plug-in.
using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Reflection;
namespace FNF.Utility { public enum VoiceType { Default = 0 } }
namespace FNF.XmlSerializerSetting { public interface ISettingFormData {} }
namespace FNF.BouyomiChanApp {
    public interface IPlugin {
        string Name { get; }
        string Version { get; }
        string Caption { get; }
        FNF.XmlSerializerSetting.ISettingFormData SettingFormData { get; }
        void Begin();
        void End();
    }
    public static class Pub {
        public static int AddTalkTask(string text, int speed, int pitch, int volume, FNF.Utility.VoiceType voice, string wav) {
            if (text != "こんにちは" || speed != 115 || pitch != -1 || volume != -1) throw new Exception();
            using (BinaryWriter w = new BinaryWriter(File.Create(wav))) {
                w.Write(Encoding.ASCII.GetBytes("RIFF")); w.Write(16036);
                w.Write(Encoding.ASCII.GetBytes("WAVEfmt ")); w.Write(16); w.Write((short)1); w.Write((short)1);
                w.Write(8000); w.Write(16000); w.Write((short)2); w.Write((short)16);
                w.Write(Encoding.ASCII.GetBytes("data")); w.Write(16000);
                for(int i=0;i<8000;i++) w.Write((short)(3000*Math.Sin(i*0.1)));
            }
            return 1;
        }
        public static void Main() {
            IPlugin plugin = (IPlugin)Assembly.LoadFrom("Plugin_Orbit.dll").CreateInstance("Orbit.Plugin_Orbit");
            plugin.Begin();
            Thread.Sleep(300);
            Console.WriteLine("ready");
            Console.ReadLine();
            plugin.End();
        }
    }
}
