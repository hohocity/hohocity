// Record the next N seconds of the village (picture and sound) as a video file, on the visitor's own device.
import { audioStream } from "../audio/voice";

export async function recordClip(seconds: number) {
  const canvas = document.querySelector<HTMLCanvasElement>(".stage canvas");
  if (!canvas || !("MediaRecorder" in window)) throw new Error("This browser can't record the page.");
  const stream = canvas.captureStream(30);
  const a = audioStream();
  if (a) for (const t of a.getAudioTracks()) stream.addTrack(t);
  const type = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start(500);
  await new Promise((r) => setTimeout(r, seconds * 1000));
  rec.stop();
  await done;
  const blob = new Blob(chunks, { type: type.split(";")[0] || "video/webm" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `hohohold-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${blob.type.includes("mp4") ? "mp4" : "webm"}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
