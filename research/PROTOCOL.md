# Numa Superstore: development evidence and research method

Prepared 6 November 2026. This is a working research document, not a completed dissertation or a set of experimental findings.

## Research focus

Evaluate the behaviour of equivalent commercial mobile apps when they access a shared cloud AI service. Flutter and React Native form the primary cross-platform comparison. Kotlin for Android is a separate native reference. Do not combine them into a single league table of supposedly interchangeable technologies.

The submitted proposal mentions native, hybrid and cross-platform approaches. The selected implementation set includes native and cross-platform approaches. It does not include a separate hybrid/WebView framework. Confirm the final title and this distinction with the supervisor when the proposal is marked.

## Research questions

1. How do Flutter and React Native differ in startup, memory, CPU use and responsiveness for the same Numa Superstore tasks?
2. What happens to memory and responsiveness while a cloud AI request is in progress?
3. How much of the observed chat delay comes from the shared server/model rather than the mobile client?
4. What development and maintenance trade-offs arise when integrating the same AI-backed API?
5. How do the separately reported native Android observations contextualise the cross-platform findings?

## Current implementation

The existing Flutter app has been retained. Its original edited files are backed up. Registration and login now use a shared Express backend. SQLite stores accounts, hashed passwords, session records and the product catalogue. Clients retain session tokens in memory, requiring login after restarting an app.

Flutter obtains products from the backend. Search and filtering remain client-side. Product details and the temporary cart remain available. The chatbot calls the backend and handles waiting, errors and timeouts. Checkout is a placeholder and is outside the proposal's minimum feature set.

React Native and native Kotlin companion source has been added under implementations. Both use the same accounts, six products, cart operations and chat endpoint. Kotlin uses Android Views. React Native uses its native component system. They are functionally matched prototypes, not pixel-identical interfaces.

The live assistant uses the same product records that the catalogue API returns. It receives a single message per request. All clients use this same conversational limitation. No AI key is placed in mobile source.

## Evidence already obtained

- Five backend tests passed, including registration, password checks, logout, persistence, chat validation, fixture labels and simulated quota failures.
- Six Flutter tests passed, including form validation and HTTP contract checks.
- Flutter code analysis passed with no issues after fixes.
- Three React Native tests passed, including the catalogue/cart journey and visible fixture labels.
- React Native TypeScript and lint checks passed on the authored app and tests.
- Flutter, React Native (x86_64) and Kotlin debug APKs built successfully.

These are software verification results. They are not measurements of framework performance. Kotlin runtime behaviour has not been verified on a phone. React Native's debug APK requires its Metro development server; release bundling and device execution remain to be verified.

## Outstanding execution blockers

The existing emulator failed to launch and reported that hardware acceleration was unavailable to the process. No Android device was connected during the checks. Therefore, no emulator experiment or visual phone verification has been completed.

A previous real AI request returned HTTP 429 from the provider. Its cause must be confirmed through the account's API limits and billing state. An automated test deliberately simulates insufficient quota; that test is not evidence that the real account has that exact error code.

## Experimental controls

Use the same Android virtual-device image, API level, RAM, CPU allocation, screen size, refresh rate and graphics configuration. Record the Windows host specifications, Java/SDK/framework versions, build settings, APK hashes and date. Keep only one emulator active and avoid heavy background workloads.

Use equivalent release builds for the main comparison. Flutter profile builds and framework-specific tools can support diagnosis, but report those sessions separately. Debug startup, development-server overhead and instrumentation overhead must not be mixed into the primary release dataset. Flutter's profiling guidance and React Native's performance guidance explain why build modes matter. [Flutter](https://docs.flutter.dev/perf/ui-performance), [React Native](https://reactnative.dev/docs/performance).

Warm each installed app with five unrecorded launches. Collect at least 30 measured process-cold launches per app, using a seeded random trial order. A force-stopped process does not make the device's storage caches cold. Record the distinction. Android distinguishes initial display and fully drawn startup; the provided script's activity TotalTime is a launcher-start proxy, not proof that the full catalogue is ready. [Android startup guidance](https://developer.android.com/topic/performance/issues/launch-time).

Keep the six-product dataset constant. This small catalogue cannot support claims about very large stores. Match test accounts, prompts, chat history length, output-token limits, server settings and network conditions.

## Workloads and measurements

| Workload | Required observation | Collection status |
|---|---|---|
| Process-cold launch to login | Activity TotalTime; distinguish from full readiness | Script prepared; no device data |
| Idle login screen | Total process PSS after a fixed settling interval | Script prepared; no device data |
| Login and catalogue | Time from action to visible, usable catalogue | UI automation/instrumentation still needed |
| Search/filter/product/cart | Action-to-visible-update latency; task CPU and memory | Device instrumentation still needed |
| Chat with controlled fixture | Client waiting/rendering costs with a constant response | Backend mode prepared; mobile timing still needed |
| Chat with live model | End-to-end latency, errors, PSS and CPU while waiting | Blocked pending AI access and device |
| UI smoothness | Frame timing or missed frames during a fixed interaction | Common tracing method still needed |

Use the same operating-system process-memory metric for comparisons. Framework heap statistics can help diagnose problems but do not represent equal portions of total memory across runtimes. Android dumpsys provides process diagnostic data. [Android dumpsys](https://developer.android.com/tools/dumpsys).

The collection script deliberately does not use gfxinfo as a cross-framework UI ranking: Flutter's rendering surfaces may not be represented in the same way as native Views. Establish and validate a common system trace before comparing UI smoothness.

## AI conditions

The live condition accesses the configured model. Backend responses include model identity, mode, server duration and AI-call duration. These server timings are diagnostic components; they do not themselves measure mobile end-to-end latency. Their subtraction from client elapsed time is only an approximate remainder that includes network transport and scheduling.

The fixture condition is a fixed, visibly labelled non-AI response with a 250 ms target server delay. Actual scheduling can add delay, so use recorded timings. Keep its dataset separate. This allows work on the app while live API access is unavailable; it cannot establish model quality or real AI throughput.

The study concerns remote AI integration. It does not test on-device inference or prove that one framework develops AI models faster. Evaluate integration effort using a dated implementation log, concrete errors encountered, API changes, dependency requirements and reproducible examples. Do not invent development hours retrospectively.

## Analysis

Retain raw command output and unmodified trial rows. Report the number of successes, failures, median, mean, standard deviation, range and the explicitly defined nearest-rank 95th percentile. With 30 observations, tail estimates are imprecise. Do not silently discard slow runs or API errors.

The analysis script currently summarises startup and idle-memory rows only. It does not calculate statistical significance or decide which framework is best. Add confidence intervals/effect sizes when actual data and an appropriate analysis design are available. Report Kotlin in a separate contextual section.

## Literature starting points

Biørn-Hansen, A., Rieger, C., Grønli, T.-M., Majchrzak, T. A. and Ghinea, G. (2020), 'An empirical investigation of performance overhead in cross-platform mobile development frameworks', Empirical Software Engineering, 25, pp. 2997–3040. The study reports metric-dependent overhead and exceptions; it does not justify assuming a universal native winner. Its older framework versions also limit transfer to the current prototypes. [Original paper](https://link.springer.com/article/10.1007/s10664-020-09827-6).

Oliveira, W., Moraes, B., Castor, F. and Fernandes, J. P. (2023), 'Analyzing the Resource Usage Overhead of Mobile App Development Frameworks', EASE '23, pp. 152–161. The authors studied controlled benchmarks and applications and found workload-dependent resource outcomes. This supports using explicit Numa workloads rather than asserting an overall framework ranking. [Author institution's record](https://research.utwente.nl/en/publications/analyzing-the-resource-usage-overhead-of-mobile-app-development-f/).

These are starting references, not an exhaustive review. Document search terms, databases, dates, inclusion criteria, framework versions, workloads and limitations. Existing comparative studies mean the final report must not claim that no related research exists. A narrower contribution is a reproducible, version-specific commercial workload with separately measured cloud-AI waiting behaviour.

## Completion sequence

1. Finish Android build validation and launch the existing virtual device successfully.
2. Verify registration, login, catalogue, cart, chat errors and sign out visually in all apps.
3. Resolve live AI access and confirm one genuine reply in each client.
4. Freeze equivalent features and agree the method with the supervisor.
5. Finish task/CPU/frame instrumentation and collect controlled and live datasets.
6. Analyse actual data and diagnose observed bottlenecks.
7. Write findings, limitations and conclusions; complete the literature review and references.
8. Prepare the demonstration and explanation of the implementation.

No framework performance findings or completed dissertation are claimed in this document.

## Emulator smoke verification update

The Android emulator connected successfully after the earlier connection issue. The Flutter app was installed, launched and visually verified. A synthetic account successfully signed in and the shared product catalogue loaded. This is functional smoke evidence, not a performance benchmark. Other client runtime tests and the live AI check remain outstanding.

The latest x86_64 Flutter debug APK was installed successfully. Login with the synthetic account and catalogue loading passed on emulator-5554. Prices were visually confirmed with correct pound signs. The app was left on the home screen. No performance measurements were collected in this smoke test.

## Shopping and chat verification update

All 15 Flutter shopping smoke checks passed on emulator-5554, including combined search/category filtering, product details and cart arithmetic. Existing cart contents were preserved. The chat interface passed with an explicitly labelled non-AI fixture, and the backend was restored to live mode. The real provider log identifies credit_balance_exhausted. The backend now reports that condition accurately, and five backend tests pass. No performance findings or successful live AI reply are claimed.

## React Native verification update

All 28 React Native on-device functional checks passed on emulator-5554 using a synthetic account. Registration validation, catalogue/search/filtering, product details, cart arithmetic, labelled non-AI chat, wrong-password rejection, re-login and clearing a populated cart on logout were verified. The backend was restored to live mode and React Native was left on the home screen. These are debug-build functional results, not comparative performance measurements or a successful real AI response. Kotlin device-level verification remains outstanding.

## Kotlin verification update

Thirty Kotlin on-device checks passed on emulator-5554, including 28 workflow checks and two login/catalogue checks after correcting status-bar icon contrast. Accounts, search/category filtering, product details, cart arithmetic, labelled non-AI chat and clearing a populated cart on logout were verified. The backend is back in live mode, and Kotlin was left on its home screen. All three implementations now have functional smoke evidence. No comparative performance data or successful live AI response is claimed.
