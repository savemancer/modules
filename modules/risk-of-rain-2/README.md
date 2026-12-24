# Risk of Rain 2

The profile `Steam/userdata/<ID>/632360/remote/UserProfiles/<GUID>.xml`. **Close the game**; the profile syncs
through Steam Cloud — on a conflict choose the local files, otherwise the cloud restores the old value.

## Format

XML, root `<UserProfile>`. Lunar Coins are `<coins>` (older guides mention `<coin>`; both are supported).
Only the text of that tag changes; the rest of the profile is kept byte for byte.

## Status

**experimental** — synthetic profile. Some players report the value resetting after load — probably
because of Steam Cloud; needs checking on a real profile.
