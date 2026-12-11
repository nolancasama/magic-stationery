// Renders one isolated phoneme to a CAF file with AVSpeechSynthesizer's IPA attribute.
// Usage: swift scripts/phonics-ipa.swift <ipa> <out.caf> [voice-identifier]
// Used by scripts/phonics-audio.mjs (macOS only; offline system voices).
import AVFoundation
import Foundation

let args = CommandLine.arguments
guard args.count >= 3 else { FileHandle.standardError.write("usage: <ipa> <out.caf> [voice]\n".data(using: .utf8)!); exit(2) }
let ipa = args[1]
let out = URL(fileURLWithPath: args[2])
let text = NSMutableAttributedString(string: "x")
text.addAttribute(NSAttributedString.Key(AVSpeechSynthesisIPANotationAttribute), value: ipa, range: NSRange(location: 0, length: 1))
let utterance = AVSpeechUtterance(attributedString: text)
if args.count > 3, let voice = AVSpeechSynthesisVoice(identifier: args[3]) { utterance.voice = voice }
else { utterance.voice = AVSpeechSynthesisVoice(language: "en-US") }
utterance.rate = 0.4

let synth = AVSpeechSynthesizer()
var file: AVAudioFile?
var done = false
synth.write(utterance) { buffer in
  guard let pcm = buffer as? AVAudioPCMBuffer else { return }
  if pcm.frameLength == 0 { done = true; return }
  do {
    if file == nil { file = try AVAudioFile(forWriting: out, settings: pcm.format.settings, commonFormat: pcm.format.commonFormat, interleaved: pcm.format.isInterleaved) }
    try file?.write(from: pcm)
  } catch { FileHandle.standardError.write("\(error)\n".data(using: .utf8)!); exit(1) }
}
let deadline = Date().addingTimeInterval(15)
while !done && Date() < deadline { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
if file == nil { FileHandle.standardError.write("no audio produced\n".data(using: .utf8)!); exit(1) }
