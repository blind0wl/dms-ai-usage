.pragma library

// The Source registry. Every Source the plugin can show is one entry here, and
// the pill, popout tabs and settings rows are generated from this list.
//
// Field notes:
//   id            Stable key. Persisted in settings, so never change one.
//   windows.*     Which script output keys feed each Window slot. Descriptors
//                 name keys rather than requiring one shared output contract,
//                 so the scripts keep emitting what they already emit.
//   accounts      How this Source's Account selector works, if it has one.
//   login         How this Source offers to fix missing credentials, if it can.
//   sections      Ordered Sections making up the popout tab.

// The per-Account output keys a Source may emit, keyed by the unprefixed
// concept, and the overlay field each fills plus how to read it. Declared as
// data so no Source's Window shape is baked into the widget's Account adapter.
// A descriptor picks the subset it emits with pickFields() and declares the
// prefix its own wire keys wear, so the two prefixes share one row per concept.
var ACCOUNT_FIELDS = {
    SUBSCRIPTION: { field: "subscriptionType", type: "text" },
    TIER: { field: "rateLimitTier", type: "text" },
    CREDS_STATUS: { field: "credsStatus", type: "text" },
    WEEK_TOKENS: { field: "weekTokens", type: "number" },
    MONTH_TOKENS: { field: "monthTokens", type: "number" },
    WEEK_MESSAGES: { field: "weekMessages", type: "number" },
    WEEK_SESSIONS: { field: "weekSessions", type: "number" },
    TODAY_COST: { field: "todayCost", type: "number" },
    WEEK_COST: { field: "weekCost", type: "number" },
    MONTH_COST: { field: "monthCost", type: "number" },
    SPEND: { field: "spend", type: "spend" },
    BANKED_RESETS: { field: "bankedResets", type: "bankedResets" },
    EXTRA_USAGE: { field: "extraUsageEnabled", type: "boolean" },
    DAILY: { field: "daily", type: "series" },
    DAILY_COSTS: { field: "dailyCosts", type: "series" },
    WEEK_MODELS: { field: "weekModels", type: "models" },
    // Two genuinely different wire names for the same slot, not a prefix pair.
    FIVE_HOUR_UTIL: { field: "primaryUtil", type: "number" },
    FIVE_HOUR_RESET: { field: "primaryReset", type: "text" },
    SEVEN_DAY_UTIL: { field: "secondaryUtil", type: "number" },
    SEVEN_DAY_RESET: { field: "secondaryReset", type: "text" },
    PRIMARY_UTIL: { field: "primaryUtil", type: "number" },
    PRIMARY_RESET: { field: "primaryReset", type: "text" },
    SECONDARY_UTIL: { field: "secondaryUtil", type: "number" },
    SECONDARY_RESET: { field: "secondaryReset", type: "text" },
    TERTIARY_UTIL: { field: "tertiaryUtil", type: "number" },
    TERTIARY_RESET: { field: "tertiaryReset", type: "text" }
};

// Builds a descriptor's wire-key map from the bare suffixes its script emits.
// Every Source's per-Account keys wear the shared ACCOUNT_ prefix (#80), so the
// prefix is applied here rather than declared per Source. An unknown suffix
// would otherwise be copied through as undefined and dropped from the wire with
// nothing to show for it, so the full wire key is named here instead.
function pickFields(id, suffixes) {
    var out = {};
    for (var i = 0; i < suffixes.length; i++) {
        var key = "ACCOUNT_" + suffixes[i];
        var spec = ACCOUNT_FIELDS[suffixes[i]];
        if (!spec)
            console.warn("sources.js: descriptor \"" + id + "\" declares Account key " + key + " with no ACCOUNT_FIELDS row for suffix \"" + suffixes[i] + "\"");
        out[key] = spec;
    }
    return out;
}

// The output key every Script reports its credential state under, and the value
// that means the Source is not on this machine at all. These are Source-level
// keys rather than a descriptor's, so both readers share them from here.
var STATUS_KEY = "CREDS_STATUS";
var NOT_INSTALLED = "not_installed";

// The Account wire's three keys, shared by every Source (#80). A Script lists
// its Accounts under LIST_KEY, their Origins under ORIGINS_KEY and the
// registrations it refused under SHADOWED_KEY. One vocabulary, so the
// Descriptor carries no wire keys and the readers take the keys from here.
var LIST_KEY = "ACCOUNTS";
var ORIGINS_KEY = "ACCOUNT_ORIGINS";
var SHADOWED_KEY = "ACCOUNT_SHADOWED";

// The output key a Script reports the Requirements it could not read past under,
// beside STATUS_KEY: the names of the commands that are absent or failing, comma
// separated. The same key carries both, because a Requirement that is present
// and failing blocks the Source exactly as an absent one does (ADR 0005).
var BLOCKING_REQUIREMENT = "BLOCKING_REQUIREMENT";

// The STATUS_KEY value meaning the Script could not read the Source because a
// Requirement is absent or failing. Blocked is a fourth Source state beside Not
// installed, Missing and Unavailable, and it is the only one that names a
// command rather than a credential or an endpoint.
var BLOCKED = "blocked";

// The STATUS_KEY value for an Account cli-proxy holds disabled, and for a
// Source whose every cli-proxy Account is (ADR 0009). It carries no reading:
// the Script does not ask for one, and the Account stays listed rather than
// vanishing, because the user disabled it rather than removed it.
var DISABLED = "disabled";

// The environment a Script reads cli-proxy from. Empty unless the setting is on
// and both values are filled in, which leaves every Script on its local path.
// The widget's fetch and the settings page's listing both start Scripts with
// it, so the two agree about which Accounts exist.
function cliProxyEnvironment(enabled, url, key) {
    if (!enabled || !url || !key)
        return {};
    return { AI_USAGE_CLIPROXY_URL: String(url), AI_USAGE_CLIPROXY_KEY: String(key) };
}

// cli-proxy's own page, where an expired auth is signed in again.
function cliProxyManagementUrl(url) {
    return String(url || "").replace(/\/+$/, "") + "/management.html";
}

// The number of consecutive Not installed reports that hides a Source. Fixed,
// not a setting: one report cannot tell a genuine absence from a transient one,
// and a Source hidden by a transient report has no way back (ADR 0004).
var HIDDEN_AFTER = 2;

// The consecutive Not installed count after one report. Every completed fetch
// emits exactly one Source-level report, so this counts fetches. Any status
// other than Not installed resets it, which is what keeps an alternating
// sequence from ever hiding a Source. Pure, so the JS harness pins it.
function nextNotInstalledCount(previous, status) {
    if (status !== NOT_INSTALLED)
        return 0;
    return (previous || 0) + 1;
}

// Whether a consecutive Not installed count hides a Source. This is the one
// visibility decision, consumed by the Pill, the Popout's tab strip and the
// Overview alike so the three cannot disagree.
function isHidden(count) {
    return (count || 0) >= HIDDEN_AFTER;
}

// The origin tag a Source's Script puts on an Account it took from the Custom
// Account list rather than detecting. Every other origin names where the
// credential was found: a file's path, or an environment variable's name. Both
// are the user's own words for it, so they are shown as they come.
var CUSTOM_ORIGIN = "custom";

// What a Script is asked for when the settings page wants its Account list and
// the origins behind it, without any usage fetch. Detection is the Script's
// own, so the settings editor asks it rather than re-deriving it: a second
// implementation could disagree with the selector about what exists.
var LIST_ACCOUNTS_FLAG = "--list-accounts";

// The path to a Source's Script under the plugin directory DMS installs plugins
// in. Built here rather than at each call site because the widget's fetch and
// the settings editor's listing call have to reach the same file.
function scriptPath(pluginDirectory, pluginId, descriptor) {
    if (!pluginDirectory || !pluginId || !descriptor || !descriptor.script)
        return "";
    return pluginDirectory + "/" + pluginId + "/" + descriptor.script;
}

// Builds the "name=value" arguments a Source's Script is invoked with, one per
// Account in the settings list that carries both halves. The descriptor's
// argField says whether the value is a config directory or an API key.
//
// The widget's fetch and the settings editor's listing both build their
// arguments here, because the Script keeps the first registration of a name or
// of a value: different arguments could list an Account under a name the
// selector does not show it under, which is the disagreement this whole path
// exists to avoid.
function accountArgs(descriptor, list) {
    if (!descriptor || !descriptor.accounts || !Array.isArray(list))
        return [];
    var field = descriptor.accounts.argField;
    var out = [];
    for (var i = 0; i < list.length; i++) {
        var a = list[i];
        if (a && a.name && a[field])
            out.push(a.name + "=" + a[field]);
    }
    return out;
}

// The Accounts a Source's Script reports from outside the Custom Account list,
// in the order the Script reported them, each with the place it was detected.
// These are the Accounts the Popout's selector offers and the settings editor
// cannot edit - plus, marked `overridden`, the detected registrations the Script
// refused because a Custom Account had already taken their name or their value.
//
// `names` is the Script's Account list (LIST_KEY), `origins` its
// "name:origin" pairs (ORIGINS_KEY) and `shadowed` the registrations it
// refused (SHADOWED_KEY), all comma-separated as the wire has them. A refused
// registration is "<winner>|<name>:<origin>": what kept the name or the value,
// then what lost and where it came from. An Account the Custom Account list
// provided is reported with the CUSTOM_ORIGIN tag and dropped from the first
// list: it is the editor's own row already.
//
// An overridden registration matters as much as a live one. The Script keeps the
// first registration of a name or of a value, so a Custom Account that takes a
// detected one's place changes which credential the Source authenticates with,
// and the user has to be able to see that rather than meeting it as a rejected
// key. The winner is carried so the editor can name it: on a clash of values the
// two names differ, and a row that only says "a Custom Account" would leave the
// user guessing which of their rows did it.
//
// An Account the Script lists without an origin is still reported, with an empty
// origin. It is detected - the Custom Account list did not provide it - and
// dropping it would put the selector and the editor back where they started,
// which is worse than admitting the Script did not say where it found it.
function detectedAccounts(names, origins, shadowed) {
    var listed = splitList(names);
    var byName = originsByName(origins);

    var out = [];
    for (var i = 0; i < listed.length; i++) {
        var name = listed[i];
        var known = Object.prototype.hasOwnProperty.call(byName, name);
        if (known && byName[name] === CUSTOM_ORIGIN)
            continue;
        out.push({ name: name, origin: known ? byName[name] : "", overridden: false, winner: "" });
    }

    var pairs = splitList(shadowed);
    for (var j = 0; j < pairs.length; j++) {
        var refused = refusedRegistration(pairs[j]);
        if (!refused)
            continue;
        // A Custom Account the Script refused is the editor's own row's business,
        // and a detected Account still registered under that name was not lost.
        if (refused.origin === CUSTOM_ORIGIN)
            continue;
        var live = Object.prototype.hasOwnProperty.call(byName, refused.name);
        if (live && byName[refused.name] !== CUSTOM_ORIGIN)
            continue;
        out.push({ name: refused.name, origin: refused.origin, overridden: true, winner: refused.winner });
    }
    return out;
}

// One refused registration, "<winner>|<name>:<origin>", as its three fields, or
// null when the entry names no Account. The winner is empty for an entry that
// predates it, which leaves the row marked with no name to blame.
function refusedRegistration(entry) {
    var bar = entry.indexOf("|");
    var winner = bar < 0 ? "" : entry.substring(0, bar);
    var lost = bar < 0 ? entry : entry.substring(bar + 1);
    var at = lost.indexOf(":");
    if (at < 0)
        return null;
    return { winner: winner, name: lost.substring(0, at), origin: lost.substring(at + 1) };
}

// The origin of the detected Account a Custom Account row displaced, or null when
// the row displaced nothing. An empty string is a displaced Account whose origin
// the Script did not name, which is still a displacement. `detected` is what
// detectedAccounts() returned, so the two lists cannot disagree about which row is
// authenticating instead.
function displacedOrigin(detected, name) {
    for (var i = 0; Array.isArray(detected) && i < detected.length; i++) {
        if (detected[i].overridden && detected[i].winner === name)
            return detected[i].origin;
    }
    return null;
}

// The detected Account that kept the name or the value a Custom Account row was
// refused for, or null when no detected Account did: the row's registration can
// also be refused for something the Script cannot name, such as a config
// directory that does not exist, or because another Custom row took the name. Its
// origin is empty when the Script named the Account without saying where it is.
// `origins` and `shadowed` are the Script's own listing, so the Account this
// names is the one the Source authenticates with in the row's place.
function shadowingAccount(origins, shadowed, name) {
    var byName = originsByName(origins);
    var pairs = splitList(shadowed);
    for (var i = 0; i < pairs.length; i++) {
        var refused = refusedRegistration(pairs[i]);
        if (!refused)
            continue;
        // Only the registration the Custom row itself asked for is its business.
        if (refused.name !== name || refused.origin !== CUSTOM_ORIGIN)
            continue;
        return detectedWinner(byName, refused);
    }
    return null;
}

// The detected Account a refused Custom Account registration lost to, or null when
// the winner was another Custom row (adding it back would change no credential) or
// when the entry names no winner at all. Its origin is empty when the Script named
// the Account without saying where it is - which still names an Account the user
// has to be told about. Both readers that hand this back to the editor go through
// here, so a refused row reads the same whichever one asked.
function detectedWinner(byName, refused) {
    if (refused.winner === "")
        return null;
    var known = Object.prototype.hasOwnProperty.call(byName, refused.winner);
    var origin = known ? byName[refused.winner] : "";
    if (origin === CUSTOM_ORIGIN)
        return null;
    return { name: refused.winner, origin: origin };
}

// One Script listing as a value: the four things the Script answered with, so a
// caller can compare two listings or hand one on without the wire strings
// travelling separately.
function listing(names, origins, shadowed, answered) {
    return {
        names: names || "",
        origins: origins || "",
        shadowed: shadowed || "",
        answered: answered === true
    };
}

// What adding a Custom Account row would do to the credential the Source
// authenticates with, judged from two of the Script's own listings: the one the
// editor is showing, and the one the Script answers when the row is appended to
// the Custom Account list. The Script keeps the first registration of a name or
// of a value, so it, and not the editor, is what says whether the row takes a
// detected Account's place or is dropped in favour of one. Comparing the two keeps
// a clash the list already had from being blamed on the new row.
//
// Returns null when the row is safe to add, and otherwise why it is not:
//   { reason: "unreadable" }
//       no listing answered for this row, so there is nothing to decide on. The
//       caller must not save: a row added without an answer is the accident this
//       guard exists to stop.
//   { reason: "taken", name, origin, lost }
//       the row would take the place of the detected Account `name`, found at
//       `origin`. `lost` is true when the row wins and the Script drops that
//       detected Account, false when the Script keeps the detected Account and
//       drops the row instead - either way this row is not what the user expects.
//       A clash between two Custom rows resolves to null: it changes no detected
//       credential, and the row it makes inert is already flagged as such.
function addOutcome(before, after, candidateName) {
    if (!before || !before.answered || !after || !after.answered)
        return { reason: "unreadable" };

    var had = splitList(before.shadowed);
    var pairs = splitList(after.shadowed);
    var byName = originsByName(after.origins);
    for (var i = 0; i < pairs.length; i++) {
        // A clash the list already had is not this row's doing.
        if (had.indexOf(pairs[i]) >= 0)
            continue;
        var refused = refusedRegistration(pairs[i]);
        if (!refused)
            continue;
        // The row won, and the Script dropped a detected registration for it.
        if (refused.winner === candidateName && refused.origin !== CUSTOM_ORIGIN)
            return { reason: "taken", name: refused.name, origin: refused.origin, lost: true };
        // The row lost to a detected registration, which the Script names. An
        // origin it did not give still leaves the Account to name, so the row is
        // refused either way: it would do nothing.
        if (refused.name === candidateName && refused.origin === CUSTOM_ORIGIN) {
            var winner = detectedWinner(byName, refused);
            if (winner === null)
                continue;
            return { reason: "taken", name: winner.name, origin: winner.origin, lost: false };
        }
    }
    return null;
}

// The rows of a Custom Account list a Script did not register, by their index in
// that list, so the editor marks a row rather than a name: two rows can carry the
// same name, and only the first of them is one the Script kept. The Popout's
// selector offers only what the Script kept, so these rows do nothing - the
// Script resolves the clash by keeping the first registration of a name or of a
// value, and only it can say which those were, which is why its listing reports
// where every Account came from.
//
// `list` is the Custom Account list from the plugin settings, the form the
// editor holds it in, and `answered` says whether the Script has answered with
// its Account list at all.
//
// Without an answer there is nothing to hand out a verdict on: that is a listing
// still in flight, or one that failed, and blaming the user's rows for a Script
// that never ran would be the same lie as calling a failed listing an empty one.
// An answer that names no Account is different: the Script ran and registered
// nothing, which is exactly when a row the user added does nothing.
function unregisteredRows(names, origins, list, answered) {
    if (!answered)
        return [];
    var listed = splitList(names);
    var byName = originsByName(origins);
    var seen = {};
    var out = [];
    for (var i = 0; Array.isArray(list) && i < list.length; i++) {
        var row = list[i];
        if (!row || !row.name)
            continue;
        // A name the Script registered as a Custom Account is the one the
        // selector offers, and only its first row is that registration.
        var first = !Object.prototype.hasOwnProperty.call(seen, row.name);
        seen[row.name] = true;
        var kept = first && listed.indexOf(row.name) >= 0 && byName[row.name] === CUSTOM_ORIGIN;
        if (!kept)
            out.push(i);
    }
    return out;
}

// One comma-separated wire list as an array. An absent or empty value is no
// entries rather than one empty one.
function splitList(value) {
    if (typeof value !== "string" || value.length === 0)
        return [];
    return value.split(",");
}

// One comma-separated origin list as a name -> origin map. A pair with no colon
// names no origin, so it is skipped rather than guessed at.
function originsByName(origins) {
    return nameValueMap(splitList(origins));
}

// One "name:value" entry list as a name -> value map. The Scripts' per-Account
// keys, their origins and their model breakdowns all wear this shape, so it is
// parsed in one place; only the separator differs by key, and the caller splits
// on its own. `mapValue` transforms each value on the way in, for a value that is
// itself a list. An entry with no colon names no value, so it is skipped rather
// than guessed at.
function nameValueMap(entries, mapValue) {
    var out = {};
    for (var i = 0; Array.isArray(entries) && i < entries.length; i++) {
        var at = entries[i].indexOf(":");
        if (at < 0)
            continue;
        var value = entries[i].substring(at + 1);
        out[entries[i].substring(0, at)] = mapValue ? mapValue(value) : value;
    }
    return out;
}

// The command that runs a Source's Script: a watchdog around bash, because a run
// that never exits (a hung CLI, a stalled curl) would otherwise leave a fetch or
// a settings page waiting on it. Built here so the widget's fetch and the
// settings editor's listing are started the same way, `args` being whatever that
// caller passes the Script.
function scriptCommand(pluginDirectory, pluginId, descriptor, args) {
    return ["timeout", "120", "bash", scriptPath(pluginDirectory, pluginId, descriptor)].concat(args || []);
}

// One line of a Script's output split into its key and its value, or null when
// the line carries no "=". Both the widget's fetch parser and the settings
// editor's listing parser read the same wire, so they split it the same way.
function wirePair(line) {
    if (!line)
        return null;
    var at = line.indexOf("=");
    if (at < 0)
        return null;
    return { key: line.substring(0, at), value: line.substring(at + 1) };
}

var SOURCES = [
    {
        id: "claude",
        labelKey: "Claude",
        brandColor: "#D97757",
        script: "get-claude-usage",
        // Claude's script reports its Windows under different names and emits
        // ISO-8601 reset strings. The parser normalises both to epoch ms.
        // It reports no window length, so the fixed 5h and 7d lengths are
        // declared here instead; the others read theirs from their script.
        windows: {
            primary: {
                util: "FIVE_HOUR_UTIL",
                reset: "FIVE_HOUR_RESET",
                windowSeconds: 18000,
                labelKey: "5h Rate Window"
            },
            secondary: {
                util: "SEVEN_DAY_UTIL",
                reset: "SEVEN_DAY_RESET",
                windowSeconds: 604800,
                labelKey: "7-Day Usage"
            }
        },
        accounts: {
            settingKey: "customProfiles",
            // What the editor calls that state on Claude's page, where an
            // Account is a Profile throughout the copy.
            overriddenKey: "overridden by your Custom Profile",
            // The heading the settings editor gives the read-only list of what
            // the Script found. It follows the Source's own word for an
            // Account, so Claude's page says Profiles throughout.
            detectedTitleKey: "Detected Profiles",
            argField: "path",
            labelKey: "Profile",
            overlay: true,
            titleKey: "Custom Profiles",
            descriptionKey: "Track extra Claude config directories. Point at a CLAUDE_CONFIG_DIR (the folder containing projects/). ~/.claude, Claude Code Switcher and claude-code-profiles are detected automatically.",
            fieldLabelKey: "Config directory",
            placeholder: "~/.ccp/data/work",
            fields: pickFields("claude", [
                "SUBSCRIPTION", "TIER", "CREDS_STATUS", "BANKED_RESETS",
                "WEEK_TOKENS", "MONTH_TOKENS", "WEEK_MESSAGES",
                "WEEK_SESSIONS", "TODAY_COST", "WEEK_COST",
                "MONTH_COST", "EXTRA_USAGE", "SPEND", "DAILY",
                "DAILY_COSTS", "WEEK_MODELS",
                "FIVE_HOUR_UTIL", "FIVE_HOUR_RESET",
                "SEVEN_DAY_UTIL", "SEVEN_DAY_RESET"
            ])
        },
        login: {
            kind: "cli",
            program: "claude",
            args: ["auth", "login", "--claudeai"],
            // The selected Account's config directory is exported for the CLI,
            // so logging into one Account does not touch another.
            env: {
                variable: "CLAUDE_CONFIG_DIR",
                accountField: "path"
            }
        },
        status: {
            titleKey: "Usage endpoint unavailable",
            bodyKey: "This Source's usage endpoint could not be reached. Showing the last known values.",
            emptyBodyKey: "This Source's usage endpoint could not be reached. No usage data to show yet."
        },
        planStyle: "subscription",
        sections: [
            { type: "header" },
            { type: "accounts" },
            { type: "login" },
            { type: "status" },
            { type: "windows", counts: true },
            { type: "spend" },
            {
                type: "stats",
                captionKey: "At API rates, not what you pay",
                columns: [
                    {
                        labelKey: "Today",
                        value: { kind: "tokens", key: "todayTokens" },
                        sub: { kind: "cost", key: "todayCost" },
                        accent: true
                    },
                    {
                        labelKey: "Week",
                        value: { kind: "tokens", key: "weekTokens" },
                        sub: { kind: "cost", key: "weekCost" }
                    },
                    {
                        labelKey: "Month",
                        value: { kind: "tokens", key: "monthTokens" },
                        sub: { kind: "cost", key: "monthCost" }
                    }
                ]
            },
            { type: "chart", overlay: true },
            { type: "models", nameStyle: "short" }
        ]
    },
    {
        id: "chatgpt",
        labelKey: "ChatGPT",
        brandColor: "#10A37F",
        script: "get-chatgpt-usage",
        windows: {
            primary: {
                util: "PRIMARY_UTIL",
                reset: "PRIMARY_RESET",
                windowSecondsKey: "PRIMARY_WINDOW_SECONDS"
            },
            secondary: {
                util: "SECONDARY_UTIL",
                reset: "SECONDARY_RESET",
                windowSecondsKey: "SECONDARY_WINDOW_SECONDS"
            }
        },
        accounts: {
            settingKey: "customChatgptAccounts",
            overriddenKey: "overridden by your Custom Account",
            detectedTitleKey: "Detected Accounts",
            argField: "path",
            labelKey: "Account",
            titleKey: "Custom ChatGPT Accounts",
            descriptionKey: "Track extra Codex accounts. Point at a CODEX_HOME (the folder containing auth.json). ~/.codex is detected automatically as \"default\".",
            fieldLabelKey: "Config directory",
            placeholder: "~/.codex-work",
            fields: pickFields("chatgpt", [
                "SUBSCRIPTION", "CREDS_STATUS", "BANKED_RESETS", "WEEK_TOKENS",
                "MONTH_TOKENS", "WEEK_MESSAGES", "WEEK_SESSIONS",
                "TODAY_COST", "WEEK_COST", "MONTH_COST", "DAILY_COSTS",
                "DAILY", "WEEK_MODELS",
                "PRIMARY_UTIL", "PRIMARY_RESET",
                "SECONDARY_UTIL", "SECONDARY_RESET"
            ])
        },
        login: {
            kind: "cli",
            program: "codex",
            args: ["login"],
            env: {
                variable: "CODEX_HOME",
                accountField: "path"
            }
        },
        status: {
            titleKey: "Usage endpoint unavailable",
            bodyKey: "This Source's usage endpoint could not be reached. Showing the last known values.",
            emptyBodyKey: "This Source's usage endpoint could not be reached. No usage data to show yet."
        },
        planStyle: "plan",
        sections: [
            { type: "header" },
            { type: "accounts" },
            { type: "login" },
            { type: "status" },
            { type: "windows" },
            {
                type: "stats",
                captionKey: "At API rates, not what you pay",
                columns: [
                    {
                        labelKey: "Today",
                        value: { kind: "tokens", key: "todayTokens" },
                        sub: { kind: "cost", key: "todayCost" },
                        accent: true
                    },
                    {
                        labelKey: "Week",
                        value: { kind: "tokens", key: "weekTokens" },
                        sub: { kind: "cost", key: "weekCost" }
                    },
                    {
                        labelKey: "Month",
                        value: { kind: "tokens", key: "monthTokens" },
                        sub: { kind: "cost", key: "monthCost" }
                    },
                    {
                        labelKey: "This Week",
                        value: { kind: "count", key: "weekSessions", unitKey: "sessions" },
                        sub: { kind: "count", key: "weekMessages", unitKey: "msgs" },
                        text: true
                    }
                ]
            },
            { type: "chart" },
            { type: "models", nameStyle: "short" }
        ]
    },
    {
        id: "opencode",
        labelKey: "opencode Go",
        brandColor: "#A78BFA",
        script: "get-opencode-go-usage",
        // The endpoint reports ISO-8601 reset times and no window length, so
        // the fixed 5h, 7d and ~30d lengths are declared here for Pacing. Its
        // three windows are the response's `rolling`, `weekly` and `monthly`
        // entries; the monthly entry is the tertiary Window no other Source
        // reports. The resets fall on boundaries rather than as rolling
        // spans, so the lengths are declared rather than derived.
        windows: {
            primary: {
                util: "PRIMARY_UTIL",
                reset: "PRIMARY_RESET",
                windowSeconds: 18000,
                labelKey: "5h Window"
            },
            secondary: {
                util: "SECONDARY_UTIL",
                reset: "SECONDARY_RESET",
                windowSeconds: 604800,
                labelKey: "Weekly Window"
            },
            tertiary: {
                util: "TERTIARY_UTIL",
                reset: "TERTIARY_RESET",
                windowSeconds: 2592000,
                labelKey: "Monthly Window"
            }
        },
        accounts: {
            // opencode Go is keyed rather than directory-backed, so Accounts
            // are passed to the script as name=api-key, like Z.ai.
            settingKey: "customOpencodeAccounts",
            overriddenKey: "overridden by your Custom Account",
            detectedTitleKey: "Detected Accounts",
            argField: "key",
            labelKey: "Account",
            titleKey: "Custom opencode Accounts",
            descriptionKey: "Track extra opencode Go Accounts by API key. An API key from the pi coding agent auth store (~/.pi/agent/auth.json) is detected automatically as \"default\".",
            fieldLabelKey: "API key",
            placeholder: "",
            fields: pickFields("opencode", [
                "CREDS_STATUS",
                "PRIMARY_UTIL", "PRIMARY_RESET",
                "SECONDARY_UTIL", "SECONDARY_RESET",
                "TERTIARY_UTIL", "TERTIARY_RESET"
            ])
        },
        login: {
            // There is no CLI login flow to shell out to, and the opencode
            // binary is not required. The fix is an API key in the settings.
            kind: "text",
            titleKey: "API key rejected",
            bodyKey: "Check your opencode Go key in the plugin settings."
        },
        // The endpoint is undocumented, so it can fail in ways the user cannot
        // fix. That state gets its own card, deliberately without a settings
        // pointer, and the Window cards stay as the last known values.
        status: {
            titleKey: "Usage endpoint unavailable",
            bodyKey: "opencode's usage endpoint could not be reached. Showing the last known values.",
            emptyBodyKey: "opencode's usage endpoint could not be reached. No usage data to show yet."
        },
        planStyle: "plan",
        // The response carries no plan name and no spend, so the tab holds the
        // Source name and its Window cards, with no stats, chart or models.
        // The caption under the Windows card says why the weekly and monthly
        // Windows legitimately diverge: the monthly allowance is
        // quota-weighted by model.
        sections: [
            { type: "header" },
            { type: "accounts" },
            { type: "login" },
            { type: "status" },
            { type: "windows", captionKey: "Monthly Utilisation is quota-weighted by model" }
        ]
    },
    {
        id: "zai",
        labelKey: "Z.ai",
        brandColor: "#4F7CFF",
        script: "get-zai-usage",
        windows: {
            primary: {
                util: "PRIMARY_UTIL",
                reset: "PRIMARY_RESET",
                windowSecondsKey: "PRIMARY_WINDOW_SECONDS"
            },
            secondary: {
                util: "SECONDARY_UTIL",
                reset: "SECONDARY_RESET",
                windowSecondsKey: "SECONDARY_WINDOW_SECONDS"
            }
        },
        accounts: {
            // Z.ai has no local config directory to point at, so Accounts are
            // passed to the script as name=api-key rather than name=path.
            settingKey: "customZaiAccounts",
            overriddenKey: "overridden by your Custom Account",
            detectedTitleKey: "Detected Accounts",
            argField: "key",
            labelKey: "Account",
            titleKey: "Custom Z.ai Accounts",
            descriptionKey: "Track extra Z.ai accounts by API key. A key from the pi coding agent config (~/.pi/agent/models.json) is detected automatically as \"default\".",
            fieldLabelKey: "API key",
            placeholder: "",
            fields: pickFields("zai", [
                "CREDS_STATUS",
                "TODAY_COST", "WEEK_COST", "MONTH_COST",
                "PRIMARY_UTIL", "PRIMARY_RESET",
                "SECONDARY_UTIL", "SECONDARY_RESET"
            ])
        },
        login: {
            // Text only: there is no CLI login flow to shell out to. The fix is
            // an API key in the plugin settings.
            kind: "text",
            titleKey: "API key rejected",
            bodyKey: "Check your Z.ai API key in the plugin settings."
        },
        status: {
            titleKey: "Usage endpoint unavailable",
            bodyKey: "This Source's usage endpoint could not be reached. Showing the last known values.",
            emptyBodyKey: "This Source's usage endpoint could not be reached. No usage data to show yet."
        },
        planStyle: "plan",
        sections: [
            { type: "header" },
            { type: "accounts" },
            { type: "login" },
            { type: "status" },
            { type: "windows" },
            {
                type: "stats",
                captionKey: "At API rates, not what you pay",
                columns: [
                    {
                        labelKey: "Today",
                        value: { kind: "tokens", key: "todayTokens" },
                        sub: { kind: "cost", key: "todayCost" },
                        accent: true
                    },
                    {
                        labelKey: "Week",
                        value: { kind: "tokens", key: "weekTokens" },
                        sub: { kind: "cost", key: "weekCost" }
                    },
                    {
                        labelKey: "Month",
                        value: { kind: "tokens", key: "monthTokens" },
                        sub: { kind: "cost", key: "monthCost" }
                    }
                ]
            },
            { type: "chart" },
            { type: "models", nameStyle: "raw" }
        ]
    }
];

// The Overview's tab entry. The Overview is not a Source: it has no provider, no
// credentials and nothing of its own to fetch, so it is not in SOURCES and the
// checks that pin a Descriptor's shape do not claim it is one (ADR 0003). It is
// still a tab entry carrying a Section, so the popout's strip and SourceTab's
// Section list are generated from one list rather than from a second,
// hand-written path that could disagree with the first.
var OVERVIEW_TAB = {
    id: "overview",
    labelKey: "Overview",
    sections: [
        { type: "overview" }
    ]
};

function byId(id) {
    for (var i = 0; i < SOURCES.length; i++) {
        if (SOURCES[i].id === id)
            return SOURCES[i];
    }
    return null;
}

function ids() {
    return SOURCES.map(function (s) {
        return s.id;
    });
}

// Reconciles a persisted Source list against the registry. Unknown ids and
// duplicates are dropped and the caller's order is preserved. Registry ids the
// list omits are *not* added here; resolveList decides which omissions mean a
// deliberately disabled Source and which mean a newly added one.
function reconcileList(stored) {
    var knownIds = ids();
    var out = [];
    if (Array.isArray(stored)) {
        for (var i = 0; i < stored.length; i++) {
            if (knownIds.indexOf(stored[i]) >= 0 && out.indexOf(stored[i]) < 0)
                out.push(stored[i]);
        }
    }
    return out;
}

// The ordered list of enabled Sources, from whatever was persisted.
//
// An absent list means the user has never configured it, so every Source starts
// on. An explicitly empty list means they turned them all off, and is respected
// so the last Source can be switched off.
//
// `known` is the set of registry ids the user has already been shown. It is what
// separates a Source they deliberately switched off from one the registry gained
// since they last saved: a Source that is absent but known stays off, while one
// they have never seen is appended, enabled. Without it, an omission is
// ambiguous, so every missing id is appended and no Source can be switched off.
function resolveList(stored, known) {
    if (stored === null || stored === undefined)
        return ids();
    if (Array.isArray(stored) && stored.length === 0)
        return [];

    var enabled = reconcileList(stored);
    var seen = Array.isArray(known) ? known : null;
    var all = ids();
    for (var i = 0; i < all.length; i++) {
        if (enabled.indexOf(all[i]) >= 0)
            continue;
        // No `known` means the caller has no memory of earlier registry ids, so
        // a missing id is treated as newly added and switched on. This keeps a
        // config written before `known` existed working the way it did.
        if (seen === null || seen.indexOf(all[i]) < 0)
            enabled.push(all[i]);
    }
    return enabled;
}

// The Source's Tightest Window: whichever of its reported Windows carries the
// highest Utilisation, so the limit that will stop the user first is the one a
// row names. Which Window that is varies by Source and over time, so callers
// read `window` rather than assuming a slot. A tie goes to the primary Window,
// the slot the Pill's Ring already draws. A Source with no tertiary reading
// carries none there, so two-Window Sources rank exactly as before.
//
// Returns { window, util, resetMs }, or null when the state carries no Window
// reading at all.
function tightestWindow(state) {
    if (!state)
        return null;
    var slots = ["primary", "secondary", "tertiary"];
    var best = null;
    for (var i = 0; i < slots.length; i++) {
        var w = state[slots[i]];
        if (!w || w.reported === false || typeof w.util !== "number")
            continue;
        if (best === null || w.util > best.util)
            best = { window: slots[i], util: w.util, resetMs: w.resetMs || 0 };
    }
    return best;
}

// Monetary budgets do not pretend to be rate Windows: only an enabled,
// positive finite allowance has a percentage. Claude's Monthly Budget pace is
// derived separately from the documented UTC calendar-month boundary.
function spendUtilisation(spend) {
    if (!spend || !spend.enabled || spend.limitKind !== "finite" || !(spend.limitMinor > 0))
        return null;
    return spend.usedMinor / spend.limitMinor * 100;
}

function pillUtilisation(state) {
    if (!state)
        return null;
    if (state.primary && state.primary.reported !== false)
        return state.primary.util;
    if (state.secondary && state.secondary.reported !== false)
        return state.secondary.util;
    return spendUtilisation(state.spend);
}

// Whether a Source's state holds a reading a surface can draw. A fetch reports
// one by setting hasData, and that flag survives a later failure: a last-good
// reading is still a reading, so the Overview's bar and the Window card draw it
// stale rather than as a fresh zero. Every state that means "nothing was read"
// - not_installed, missing, expired, an unavailable endpoint with no fallback,
// and the Blocked state a failing or absent Requirement produces - carries none.
// This is the one place the rule lives, so the surfaces that draw a reading
// cannot disagree about whether a Source has anything to draw.
//
// The Pill's Ring asks a narrower question, whether the reading is current, and
// draws its hollow ring for a degraded Source even when a last-good reading is
// kept for these surfaces (ADR 0002).
function hasReading(state) {
    return !!state && state.hasData === true;
}

function bankedResetAdvice(account, now) {
    var resets = account.bankedResets;
    var held = resets.count;
    var nextExpiry = null;
    for (var i = 0; i < resets.expiries.length; i++) {
        var expiry = resets.expiries[i];
        if (expiry < now)
            held--;
        else if (nextExpiry === null || expiry < nextExpiry)
            nextExpiry = expiry;
    }
    if (held <= 0)
        return null;

    var day = 24 * 60 * 60 * 1000;
    var expiresSoon = nextExpiry !== null && nextExpiry - now <= day;
    var advice = "";
    if (account.credsStatus === "ok") {
        var useNow = account.windows.some(function (w) {
            return (expiresSoon && w.util > 0)
                || (w.windowSeconds === 604800 && w.util >= 90 && w.resetMs - now > day);
        });
        advice = useNow ? "use" : "hold";
    }
    return { held: held, nextExpiry: nextExpiry, expiresSoon: expiresSoon, advice: advice };
}

function bankedResetRows(state, now, selected) {
    var rows = [];
    var accounts = state && state.bankedResetAccounts || [];
    for (var i = 0; i < accounts.length; i++) {
        var account = accounts[i];
        if (selected && selected !== "all" && account.name !== selected)
            continue;
        var row = bankedResetAdvice(account, now);
        if (row) {
            row.account = state.accounts.length > 1 ? account.name : "";
            rows.push(row);
        }
    }
    return rows;
}

// One Overview row. It carries everything the Overview tab draws, so the tab is
// a dumb repeater and every ranking rule stays testable here.
//
// A Source that has reported a reading is ranked, except a Missing or a Blocked
// one: credentials can lapse after a good fetch, and a missing Requirement means
// no credential was read at all, so neither row draws a stale bar. An Unavailable
// Source keeps its last known reading and flags it stale, because a stale reading
// is still a reading. A Source with no reading yet carries no Tightest Window, so
// the row cannot draw a fabricated zero.
//
// A Blocked row carries the commands its Script could not read past, so the
// Overview can name them without reading the registry.
//
// Returns null for a hidden Source: hiding is a display decision the widget
// makes once (Sources.isHidden), so this reads the shared value rather than
// re-deriving the rule from a single status.
function overviewRow(state, now) {
    if (!state || !state.id || state.hidden === true)
        return null;

    var d = byId(state.id);
    var missing = state.credsStatus === "missing" || state.credsStatus === "expired";
    var unavailable = state.credsStatus === "unavailable";
    var blocked = state.credsStatus === BLOCKED;
    var disabled = state.credsStatus === DISABLED;
    var reading = hasReading(state) && !disabled;
    var tightest = reading && !blocked ? tightestWindow(state) : null;
    var budgetUtil = !tightest && reading ? spendUtilisation(state.spend) : null;
    var which = tightest ? tightest.window : null;
    var declared = which && d && d.windows[which] ? d.windows[which] : null;
    var win = which ? state[which] || {} : {};

    return {
        id: state.id,
        // The display name stays a key: translation is the renderer's job.
        labelKey: d ? d.labelKey : state.id,
        // Which Window was tightest, and the label the descriptor gives it. The
        // label follows the Window; when the descriptor names none, windowSeconds
        // lets the renderer fall back to its own duration formatting.
        window: which,
        windowLabelKey: budgetUtil !== null ? "Monthly budget" : declared && declared.labelKey ? declared.labelKey : null,
        windowSeconds: win.windowSeconds || (declared && declared.windowSeconds) || 0,
        util: tightest ? tightest.util : budgetUtil !== null ? budgetUtil : 0,
        resetMs: tightest ? tightest.resetMs : 0,
        bankedResets: bankedResetRows(state, now),
        // Ranked means the row holds a current-enough reading to sort by.
        ranked: reading && !missing && !blocked && (!!tightest || budgetUtil !== null),
        // Stale marks an Unavailable Source's last known reading as not current.
        stale: reading && unavailable,
        // Missing, Blocked and Unavailable are the three degraded states, and
        // each renders differently: a login affordance, a line naming the
        // commands a Requirement needs, or a dimmed stale bar.
        missing: missing,
        unavailable: unavailable,
        blocked: blocked,
        // Every Account cli-proxy holds for the Source is disabled, so it has
        // no reading to rank and no sign-in to offer.
        disabled: disabled,
        // The commands a Blocked Source could not read past, in the order its
        // Script reported them. Empty for every other state.
        requirements: blocked ? splitList(state.blockingRequirement) : [],
        degraded: missing || unavailable || blocked,
        // The sign-in a Missing row mirrors from the Source tab's Login Section:
        // the descriptor says whether the Source has a CLI flow to run or only a
        // key to point at. Carried here so the row can be drawn by a repeater
        // that knows nothing about descriptors.
        // A cli-proxy Source signs in on cli-proxy's page, whatever its local
        // login would be.
        loginKind: state.cliProxy === true ? "cli" : d && d.login ? d.login.kind : null,
        loginBodyKey: d && d.login && d.login.bodyKey ? d.login.bodyKey : null
    };
}

// The Overview's rows, in the order the tab renders them.
//
// `states` is the ordered list of visible Sources in settings order, each
// carrying its own Source id (the reader stamps it). Settings order is what ties
// fall back to, so rows do not jitter between fetches. Ranked rows come first,
// by Tightest Window Utilisation descending, so the scarcest budget is the top
// line; every Source with no reading follows them in settings order.
//
// Fewer than two rows means there is nothing to compare, so the Overview is
// absent: a comparison of one is noise.
function overviewRows(states, now) {
    if (!Array.isArray(states))
        return [];

    var ranked = [];
    var unranked = [];
    for (var i = 0; i < states.length; i++) {
        var row = overviewRow(states[i], now);
        if (!row)
            continue;
        if (row.ranked)
            ranked.push({ row: row, at: i });
        else
            unranked.push(row);
    }

    ranked.sort(function (a, b) {
        if (b.row.util !== a.row.util)
            return b.row.util - a.row.util;
        return a.at - b.at;
    });

    var out = ranked.map(function (entry) {
        return entry.row;
    }).concat(unranked);
    return out.length >= 2 ? out : [];
}
