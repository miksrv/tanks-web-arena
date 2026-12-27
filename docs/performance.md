# Battle profiling

Run `npm run dev` and open `http://localhost:5181/?autostart&seed=42&mode=breakthrough&profile`.
For manual play, use `http://localhost:5181/?profile` and enter a battle from the garage.
The console shows a table every five seconds of active play. The production build ignores the flag.

- Compare `frameP95ms`, `worstMs` and `over50ms` at the same viewport, camera, map, weather and device. Record the first window separately to catch startup costs. The seed fixes the map only.
- `cpuFrameMs` measures elapsed time inside the frame callback including `cpuDrawMs`, the renderer submission. Both can include waits. `gpuDrawMs` is an asynchronous WebGL timer sample when available. CPU and GPU work can overlap.
- Calls, triangles, textures, geometries, particles and pixel ratio describe the last frame. Heap is Chromium's approximate JS heap when available. GPU resource counts do not give VRAM usage.
- In online play, ping is in milliseconds. Traffic counts UTF-8 WebSocket payloads including connection messages, excluding transport headers. The first window can include setup traffic.
- Run `TANKS_PROFILE=1 npm run server` for server timings every 150 simulation steps or at battle end. Each tick includes simulation, snapshot creation and send calls. Bytes are total outbound payload across clients per tick. Empty battles can run faster than wall time.

Check a low flight over vegetation, a howitzer impact on dry ground, a multistage building collapse and sustained automatic fire. Compare the same sequence with the camera close and far away. At 60 Hz the frame budget is 16.7 ms. At 30 Hz the server has 33.3 ms per tick.
