let runtimePromise;

export function loadRuntime() {
  if (window.faceapi) return Promise.resolve(window.faceapi);
  if (!runtimePromise) {
    runtimePromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL("../vendor/face-api.js", import.meta.url).href;
      script.onload = () => resolve(window.faceapi);
      script.onerror = () => {
        script.remove();
        runtimePromise = undefined;
        reject(new Error("Could not load the on-device photo analyzer. Check your connection and retry."));
      };
      document.head.append(script);
    });
  }
  return runtimePromise;
}
