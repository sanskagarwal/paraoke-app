// Guest looks: the icon and colour of a person, stored as "<icon>.<hex colour>" (see services/guest_look.py).
(function () {
    const LOOK_PATTERN = /^([a-z0-9_]+)\.([0-9a-f]{6})$/;

    /** HTML for a round badge, or "" when there is no valid look. Safe to use in innerHTML. */
    function badge(look) {
        const match = LOOK_PATTERN.exec(typeof look === "string" ? look : "");
        if (!match) return "";
        return `<span class="guest-badge" style="--look:#${match[2]}" aria-hidden="true"><span class="material-symbols-outlined">${match[1]}</span></span>`;
    }

    window.ParaokeGuestLooks = { badge };
})();
