import { loadRuntime } from './runtime.js';
let ready;
export async function detectFaces(image, loadDetail) {
  const api = await loadRuntime();
  ready ??= (async () => {
    await api.tf.ready();
    const base = new URL('./', import.meta.url).href;
    await Promise.all([api.nets.tinyFaceDetector, api.nets.faceLandmark68TinyNet, api.nets.faceRecognitionNet]
      .map(net => net.isLoaded ? undefined : net.loadFromUri(base)));
  })().catch(error => { ready = undefined; throw error; });
  await ready;
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!(width > 0 && height > 0)) throw new Error('The photo has no image dimensions.');
  const options = new api.TinyFaceDetectorOptions({inputSize: 512, scoreThreshold: 0.38});
  const candidates = [];
  const canvas = document.createElement("canvas");
  try {
    for (let turns = 0; turns < 4; turns++) {
      let frame = image;
      if (turns) {
        canvas.width = turns % 2 ? height : width;
        canvas.height = turns % 2 ? width : height;
        const ctx = canvas.getContext("2d");
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(turns * Math.PI / 2);
        ctx.drawImage(image, -width / 2, -height / 2);
        frame = canvas;
      }
      const detected = await api.detectAllFaces(frame, options).withFaceLandmarks(true).withFaceDescriptors();
      const w = turns % 2 ? height : width;
      const h = turns % 2 ? width : height;
      for (const {detection, descriptor} of detected) {
        const rect = detection.box;
        const left = clip(rect.x / w), top = clip(rect.y / h);
        const right = clip((rect.x + rect.width) / w), bottom = clip((rect.y + rect.height) / h);
        const box = originalBox(left, top, right, bottom, turns);
        candidates.push({box, turns, score: detection.score, descriptor: Array.from(descriptor)});
      }
    }
  } finally { canvas.width = canvas.height = 1; }
  const faces = distinctFaces(candidates);
  const small = faces.filter(({box}) => Math.max(box.width*width, box.height*height) < 0.18*Math.max(width,height));
  if (loadDetail && small.length) {
    const detail = await loadDetail();
    try {
      for (const face of small) {
        const reading = await closerReading(api, options, detail, face);
        if (reading) (face.reviewDescriptors ??= []).push(reading);
      }
    } finally { detail.close(); }
  }
  return faces;
}

// Find the quarter turn that puts faces upright, or null when no turn stands
// out. This only locates faces. It compares nobody and keeps nothing.
export async function uprightTurns(image) {
  const api = await loadRuntime();
  await api.tf.ready();
  const net = api.nets.tinyFaceDetector;
  if (!net.isLoaded) await net.loadFromUri(new URL('./', import.meta.url).href);
  const options = new api.TinyFaceDetectorOptions({inputSize: 416, scoreThreshold: 0.3});
  const {width, height} = image;
  const canvas = document.createElement("canvas");
  const scores = [];
  try {
    for (let turns = 0; turns < 4; turns++) {
      canvas.width = turns % 2 ? height : width;
      canvas.height = turns % 2 ? width : height;
      const ctx = canvas.getContext("2d");
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(turns * Math.PI / 2);
      ctx.drawImage(image, -width / 2, -height / 2);
      const found = await api.detectAllFaces(canvas, options);
      scores.push(found.reduce((sum, {score}) => sum + score * score, 0));
    }
  } finally { canvas.width = canvas.height = 1; }
  return bestTurn(scores);
}

export function bestTurn(scores) {
  const best = Math.max(...scores), turns = scores.indexOf(best);
  const next = Math.max(...scores.filter((_, i) => i !== turns));
  return best >= 0.3 && best >= 1.5 * next ? turns : null;
}

export async function markedFaceDescriptor(scan, box) {
  const width = box.width * scan.width, height = box.height * scan.height;
  if (width < 1 || height < 1) return;
  const scale = Math.min(1, 640 / Math.max(width, height));
  const crop = document.createElement("canvas");
  crop.width = Math.max(1, Math.round(width * scale));
  crop.height = Math.max(1, Math.round(height * scale));
  try {
    crop.getContext("2d").drawImage(scan, box.x * scan.width, box.y * scan.height,
      width, height, 0, 0, crop.width, crop.height);
    return singleMarkedReading(await detectFaces(crop));
  } finally { crop.width = crop.height = 1; }
}

export function singleMarkedReading(faces) {
  if (faces.length !== 1 || faces[0].reviewOnly) return;
  const {box, descriptor} = faces[0];
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  // A loose marker can include a bystander at the edge.
  if (cx >= 0.25 && cx <= 0.75 && cy >= 0.25 && cy <= 0.75 && box.width * box.height >= 0.06)
    return descriptor;
}

async function closerReading(api, options, detail, {box, turns}) {
  const width = detail.width, height = detail.height;
  const side = Math.min(width, height, Math.ceil(5*Math.max(box.width*width, box.height*height)));
  if (side < 1) return;
  const left = Math.max(0, Math.min(width-side, (box.x+box.width/2)*width-side/2));
  const top = Math.max(0, Math.min(height-side, (box.y+box.height/2)*height-side/2));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(side, 640);
  const ctx = canvas.getContext("2d");
  ctx.translate(canvas.width/2, canvas.height/2);
  ctx.rotate(turns*Math.PI/2);
  ctx.drawImage(detail, left, top, side, side, -canvas.width/2, -canvas.height/2, canvas.width, canvas.height);
  try {
    const detected = await api.detectAllFaces(canvas, options).withFaceLandmarks(true).withFaceDescriptors();
    const matches = detected.map(({detection,descriptor}) => {
      const r = detection.box, size = canvas.width;
      const b = originalBox(r.x/size,r.y/size,(r.x+r.width)/size,(r.y+r.height)/size,turns);
      const mapped = {x:(left+b.x*side)/width, y:(top+b.y*side)/height,
        width:b.width*side/width, height:b.height*side/height};
      return {descriptor, overlap:boxOverlap(box,mapped)};
    }).sort((a,b)=>b.overlap-a.overlap);
    if (matches[0]?.overlap >= 0.30 && matches[0].overlap-(matches[1]?.overlap || 0) >= 0.12)
      return Array.from(matches[0].descriptor);
  } finally { canvas.width = canvas.height = 1; }
}

const clip = value => Math.max(0, Math.min(1, value));

export function originalBox(left, top, right, bottom, turns) {
  for (let i = 0; i < turns; i++) {
    [left, top, right, bottom] = [top, 1 - right, bottom, 1 - left];
  }
  return {x:left, y:top, width:right-left, height:bottom-top};
}

function boxOverlap(a,b) {
  const w = Math.max(0, Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x));
  const h = Math.max(0, Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));
  const intersection = w*h;
  return intersection / (a.width*a.height + b.width*b.height - intersection || 1);
}

export function distinctFaces(candidates) {
  const faces = [];
  for (const {box, descriptor, turns, score} of candidates.sort((a,b) => b.score - a.score)) {
    const duplicate = faces.find(face => boxOverlap(box,face.box) > 0.35);
    if (!duplicate) {
      faces.push({box, descriptor, turns, ...(score < 0.4 ? {reviewOnly:true} : {}), turnsSeen:new Set([turns])});
    } else if (!duplicate.turnsSeen.has(turns)) {
      duplicate.turnsSeen.add(turns);
      const key = score < 0.4 ? "reviewDescriptors" : "rotationDescriptors";
      (duplicate[key] ??= []).push(descriptor);
    }
  }
  return faces.map(({turnsSeen, ...face}) => face);
}
