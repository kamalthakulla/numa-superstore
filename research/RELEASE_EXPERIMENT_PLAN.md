# Release experiment plan

Recorded before primary measurement collection on 6 November 2026.

The study compares the existing Flutter and React Native implementations directly. Native Kotlin is a separately reported reference. All observations are restricted to the same Android x86_64 virtual device and this Windows host.

Build all three in release mode with the same Android target SDK, x86_64 ABI where applicable, and the existing local debug signing certificates. These are local research builds, not store releases. Native shrinker settings and framework runtime versions must be recorded rather than silently treated as identical optimisations.

The release network override permits HTTP only to the emulator-host address 10.0.2.2 for this study's backend. Other domains retain the default no-cleartext policy. Credentials, API keys and message contents must not be written into metric events.

Primary startup/idle-memory dataset: five discarded warmups per framework; 30 measured process-cold starts each; seeded random framework order; all study apps force-stopped before each start; two-second pre-start pause and five-second settling time before PSS. Preserve raw am start and dumpsys output. Activity TotalTime is a process-cold launcher-start proxy, not time to a complete catalogue and not disk-cold startup.

Controlled chat dataset: identical synthetic account role, six products, fixed prompt and response, fixture mode with a 1500 ms target delay. Each client records its own monotonic request-to-JSON-ready duration, response status and server duration. Record at least 30 successful trials per framework, preserving failed attempts as failures rather than silently replacing them. Account state and chat-history length must be controlled and recorded. Use separate pilot folders and exclude pilots from the primary results.

Client timing contains request setup, network wait and JSON parsing; it excludes guaranteed physical-screen presentation. Server-duration subtraction is an approximate remainder, not a pure framework overhead measurement. A response fixture is not an AI model and cannot establish live model throughput, quality or inference CPU cost.

Where permitted, record process CPU tick deltas and operating-system uptime around the same task window, with CLK_TCK explicitly captured. CPU percentage uses a one-core convention and can exceed 100 on multi-threaded workloads. Record quantisation and sampling overhead. Record PSS at a consistent idle state and during the controlled waiting task if a valid sample can be taken.

Try common Android FrameTimeline tracing and validate per-app frame coverage before comparison. If Flutter surfaces and native Views do not provide equivalent trace coverage, report the diagnostic limitation and do not invent a cross-framework frame-rate ranking.

Stop Metro and finish all builds before primary trials. Preserve APK/source hashes, installed flags, device properties, versions, host information available to the process, run order and raw measurements. Keep pilot and primary data separate. Do not exclude outliers after seeing results. Report success/failure counts, mean, median, standard deviation, nearest-rank p95 and uncertainty where appropriate.

Flutter documentation recommends physical-device profiling and cautions about emulator performance. The locally installed Flutter 3.47.8 includes Android x64 release artifacts and its Android device implementation allows that runtime mode. The APK must actually build and run before a release result is accepted; emulator observations cannot be generalised to real phones.

Live AI testing remains separately blocked pending provider access. Do not purchase credits or change billing. No empirical result or winner is asserted in this plan.

Sources:
https://developer.android.com/privacy-and-security/security-config
https://developer.android.com/tools/dumpsys
https://docs.flutter.dev/testing/build-modes
https://perfetto.dev/docs/data-sources/frametimeline

## Controller details fixed before pilot collection

Use an isolated Android UI Automator controller, pinned to UI Automator 2.3.0, outside the measured app process. Primary controlled-task runs use five discarded warmups per framework and 30 measured attempts each in seeded Java Random order. Freshly start the target process, sign into the same synthetic benchmark account and perform one product-detail/home transition pair, then open a new chat and submit one fixed prompt. This keeps conversation length at one greeting and one exchange for every recorded trial. Preserve failed attempts; stop an unsuccessful pilot rather than silently continue.

The controller observes accessibility-state readiness at a 25 ms polling target. Its navigation timings include gesture injection and polling, not physical presentation time. Flutter's study build disables route transitions through NUMA_BENCHMARK=true to match the other two implementations' immediate page changes; ordinary builds retain their existing policy. All release study builds are non-debuggable and shell-profileable for optional system tracing.

After one second of settling on the chat screen, sample idle PSS. During the 1500 ms fixture delay, take one pending PSS sample starting 300 ms after the send action returns. Compare the sample's finish time with the client's completion epoch timestamp and mark samples that did not finish during the wait. A single sample is not a peak measurement. Record CPU ticks from before send to after the reply is accessible. Use a minimum four-second overall trial interval to stay below the backend's account-request limit; this pacing is outside the timed request window.

Run separate pilots before acceptance. Primary startup trials are collected with the controller inactive; controlled-task observations are made with accessibility automation active, and those instrumentation conditions must be distinguished in the report.
