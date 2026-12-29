(() => {
    "use strict";

    const FILMS = [
        {
            id: "green-mile",
            title: "Зелёная миля",
            meta: "1999 · Драма",
            genre: "Драма",
            poster: "images/favicon.jpg",
            desc: "Действие происходит в 1932 году в тюрьме «Холодная гора». История о милосердии, справедливости и человечности."
        },
        {
            id: "forrest-gump",
            title: "Форрест Гамп",
            meta: "1994 · Драма / Комедия",
            genre: "Комедия",
            poster: "images/favicon.jpg",
            desc: "Форрест Гамп — парень с невысоким IQ из маленького городка в Алабаме, который невольно становится участником важнейших событий XX века."
        },
        {
            id: "interstellar",
            title: "Интерстеллар",
            meta: "2014 · Фантастика",
            genre: "Фантастика",
            poster: "images/favicon.jpg",
            desc: "Экспедиция сквозь кротовую нору у Сатурна в поисках нового дома для человечества."
        }
    ];

    const catalogGrid = document.getElementById("catalogGrid");
    const quickJumps = document.getElementById("quickJumps");
    const navButtons = document.querySelectorAll(".xp-nav .xp-btn[data-tab]");
    const tabPanels = document.querySelectorAll(".tab-panel");
    const chips = document.querySelectorAll(".chip[data-genre]");

    function renderFilms(genre = "all") {
        if (!catalogGrid) return;
        const list = genre === "all" ? FILMS : FILMS.filter((f) => f.genre === genre);
        catalogGrid.innerHTML = list.map((f) => `
            <article class="xp-window" id="film-${f.id}">
                <div class="xp-titlebar">
                    <span>${f.title}</span>
                    <span>${f.meta}</span>
                </div>
                <div class="xp-body movie-card">
                    <img class="movie-poster" src="${f.poster}" alt="${f.title}" loading="lazy">
                    <div>
                        <h2 class="movie-title">${f.title}</h2>
                        <p class="movie-desc">${f.desc}</p>
                        <button class="xp-btn green" type="button">Посмотреть фильм здесь!</button>
                    </div>
                </div>
            </article>
        `).join("");
    }

    if (quickJumps) {
        quickJumps.innerHTML = FILMS.map((f) =>
            `<a class="chip" href="#film-${f.id}" style="text-decoration:none;color:#111827;">${f.title}</a>`
        ).join("");
    }

    navButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
            const tab = btn.dataset.tab;
            navButtons.forEach((b) => b.classList.toggle("active", b === btn));
            tabPanels.forEach((p) => p.classList.toggle("active", p.id === `tab-${tab}`));
            const filterBar = document.getElementById("filterBar");
            if (filterBar) filterBar.classList.toggle("hidden", tab !== "films");
        });
    });

    chips.forEach((chip) => {
        chip.addEventListener("click", () => {
            chips.forEach((c) => c.classList.toggle("active", c === chip));
            renderFilms(chip.dataset.genre);
        });
    });

    // Клубный чат (локально)
    const clubForm = document.getElementById("clubChatForm");
    const clubInput = document.getElementById("clubChatInput");
    const clubLog = document.getElementById("clubChatLog");
    if (clubForm && clubInput && clubLog) {
        clubForm.addEventListener("submit", (e) => {
            e.preventDefault();
            const text = clubInput.value.trim();
            if (!text) return;
            const line = document.createElement("div");
            line.textContent = `Гость: ${text}`;
            clubLog.appendChild(line);
            clubLog.scrollTop = clubLog.scrollHeight;
            clubInput.value = "";
        });
    }

    // Демо-разблокировка личной комнаты
    const dmUnlockBtn = document.getElementById("dmUnlockBtn");
    const dmCodeInput = document.getElementById("dmCodeInput");
    const dmUnlockBox = document.getElementById("dmUnlockBox");
    const dmRoom = document.getElementById("dmRoom");
    if (dmUnlockBtn && dmCodeInput && dmUnlockBox && dmRoom) {
        dmUnlockBtn.addEventListener("click", () => {
            if (dmCodeInput.value.trim().length > 0) {
                dmUnlockBox.classList.add("hidden");
                dmRoom.classList.remove("hidden");
            }
        });
    }

    renderFilms("all");
})();
