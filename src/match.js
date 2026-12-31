export function matchFaces(faces, examples, assigned = []) {
  const used = new Set(assigned);
  const ranked = faces
    .map((face) => {
      const best = new Map();
      const readings = face.descriptor
        ? [face.descriptor, ...(face.rotationDescriptors || [])]
        : [];
      const standard = new Map();
      for (const [index, reading] of [
        ...readings,
        ...(face.reviewDescriptors || []),
      ].entries()) {
        for (const { person, descriptor } of examples) {
          let sum = 0;
          for (let i = 0; i < 128; i++)
            sum += (reading[i] - descriptor[i]) ** 2;
          const distance = Math.sqrt(sum);
          if (
            !face.reviewOnly &&
            index < readings.length &&
            distance < (standard.get(person) ?? Infinity)
          )
            standard.set(person, distance);
          if (distance < (best.get(person) ?? Infinity))
            best.set(person, distance);
        }
      }
      const [[person, distance] = [], [, second = Infinity] = []] = [
        ...best,
      ].sort((a, b) => a[1] - b[1]);
      const autoDistance = standard.get(person) ?? Infinity;
      return {
        face,
        person,
        distance,
        autoDistance,
        strong: autoDistance <= 0.42 && second - autoDistance >= 0.09,
      };
    })
    .sort(
      (a, b) =>
        Number(b.strong) - Number(a.strong) ||
        (a.strong
          ? a.autoDistance - b.autoDistance
          : (a.distance ?? Infinity) - (b.distance ?? Infinity)),
    );
  for (const { face, person, distance, strong } of ranked) {
    if (!person || distance > 0.56 || used.has(person)) continue;
    if (strong) {
      face.group = person;
      face.automatic = true;
      used.add(person);
    } else face.candidate = person;
  }
  for (const face of faces) if (used.has(face.candidate)) delete face.candidate;
  return faces;
}
