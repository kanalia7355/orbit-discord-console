// Built locally with .NET Framework 3.5 against the selected BouyomiChan.exe.
using System;
using System.IO;
using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using FNF.BouyomiChanApp;
using FNF.Utility;
using FNF.XmlSerializerSetting;

namespace Orbit {
    public sealed class Plugin_Orbit : IPlugin {
        public string Name { get { return "Orbit"; } }
        public string Version { get { return "1.0"; } }
        public string Caption { get { return "Orbit に読み上げ音声を渡します。"; } }
        public ISettingFormData SettingFormData { get { return null; } }

        private volatile NamedPipeServerStream active;
        private volatile Thread worker;

        public void Begin() {
            if (worker != null) return;
            worker = new Thread(Serve);
            worker.IsBackground = true;
            worker.Start();
        }

        public void End() {
            worker = null;
            NamedPipeServerStream pipe = active;
            if (pipe != null) pipe.Close();
        }

        private void Serve() {
            PipeSecurity acl = new PipeSecurity();
            acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid, null),
                PipeAccessRights.FullControl, AccessControlType.Deny));
            acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User,
                PipeAccessRights.FullControl, AccessControlType.Allow));
            while (worker == Thread.CurrentThread) {
                try {
                    using (NamedPipeServerStream pipe = new NamedPipeServerStream("Orbit.Bouyomi.v1",
                        PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 4096, 4096, acl)) {
                        active = pipe;
                        if (worker != Thread.CurrentThread) return;
                        pipe.WaitForConnection();
                        using (Timer timeout = new Timer(delegate { pipe.Close(); }, null, 30000, Timeout.Infinite)) {
                            BinaryReader input = new BinaryReader(pipe);
                            BinaryWriter output = new BinaryWriter(pipe);
                            output.Write(Encoding.ASCII.GetBytes("ORBIT1"));
                            int count = input.ReadInt32();
                            if (count == 0) { output.Write(0); continue; }
                            if (count < 1 || count > 1200) continue;
                            int speed = input.ReadInt32();
                            if (speed < 60 || speed > 200) continue;
                            byte[] bytes = input.ReadBytes(count);
                            if (bytes.Length != count) continue;
                            string text = Encoding.UTF8.GetString(bytes);
                            if (text.Length > 300) continue;
                            try {
                                byte[] wave = Render(text, speed);
                                output.Write(wave.Length);
                                output.Write(wave);
                            } catch { output.Write(-1); }
                        }
                    }
                } catch { Thread.Sleep(100); }
            }
        }

        private byte[] Render(string text, int speed) {
            string file = Path.Combine(Path.GetTempPath(), "Orbit-" + Guid.NewGuid().ToString("N") + ".wav");
            try {
                // The host writes WAV asynchronously. Never capture the system mix.
                Pub.AddTalkTask(text, speed, -1, -1, VoiceType.Default, file);
                for (int i = 0; i < 500 && worker == Thread.CurrentThread; i++) {
                    Thread.Sleep(50);
                    if (!File.Exists(file)) continue;
                    try {
                        using (FileStream stream = File.Open(file, FileMode.Open, FileAccess.Read, FileShare.None)) {
                            if (stream.Length < 44) continue;
                            if (stream.Length > 8000000) break;
                            BinaryReader reader = new BinaryReader(stream);
                            reader.ReadInt32();
                            if (reader.ReadUInt32() + 8L != stream.Length) continue;
                            stream.Position = 0;
                            return reader.ReadBytes((int)stream.Length);
                        }
                    } catch (IOException) {}
                }
                throw new IOException();
            } finally {
                try { File.Delete(file); } catch (IOException) {}
            }
        }
    }
}
