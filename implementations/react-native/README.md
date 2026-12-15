# Numa Superstore React Native companion

This app uses the existing shared backend in ../../backend.
Start that backend with npm start, then run npm start here and npm run android in a second terminal.
For automated checks use npm test -- --runInBand and npx tsc --noEmit.
The Android emulator backend address is http://10.0.2.2:3000.
Configure a different address in App.tsx before testing on another device.
The session is held in memory, and signing out clears the temporary cart.
Fixture-mode chat replies are explicitly labelled as test responses.
