using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;
using Windows.Media.SpeechSynthesis;
using Windows.Storage.Streams;

class Speech {
    public class Request {
        public string name {get;set;}
        public string text {get;set;}
        public double rate {get;set;}
    }

    static int Main() {
        try {
            var json = new JavaScriptSerializer();
            var req = json.Deserialize<Request>(new StreamReader(Console.OpenStandardInput(), Encoding.UTF8).ReadToEnd());
            var voices = SpeechSynthesizer.AllVoices.OrderByDescending(v=>v.Language.StartsWith("ja")).ToList();
            using(var output = Console.OpenStandardOutput()) {
                if (String.IsNullOrEmpty(req.text)) {
                    var bytes = Encoding.UTF8.GetBytes(json.Serialize(voices.Select(v=>new {name=v.DisplayName, language=v.Language})));
                    output.Write(bytes,0,bytes.Length);
                    return 0;
                }
                using(var engine = new SpeechSynthesizer()) {
                    engine.Voice = voices.FirstOrDefault(v=>v.DisplayName==req.name) ?? voices.First();
                    engine.Options.SpeakingRate = Math.Max(0.6,Math.Min(2,req.rate));
                    using(var audio=engine.SynthesizeTextToStreamAsync(req.text).AsTask().GetAwaiter().GetResult())
                    using(var reader=new DataReader(audio.GetInputStreamAt(0))) {
                        var size=reader.LoadAsync((uint)audio.Size).AsTask().GetAwaiter().GetResult();
                        var data=new byte[size];
                        reader.ReadBytes(data);
                        output.Write(data,0,data.Length);
                    }
                }
            }
            return 0;
        } catch (Exception e) {
            Console.Error.WriteLine(e.GetType().Name + " " + e.HResult);
            return 1;
        }
    }
}
