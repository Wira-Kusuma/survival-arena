document.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    const charCanvas = document.getElementById('charCanvas');
    const charCtx = charCanvas.getContext('2d');

    const ACHIEVEMENTS = [
        { id: 'first_blood', title: 'First Blood', desc: 'Eliminate your first enemy.', check: s => s.kills >= 1 },
        { id: 'veteran_15', title: 'Tactical Marksman', desc: 'Reach 15 total kills.', check: s => s.kills >= 15 },
        { id: 'boss_slayer', title: 'Boss Hunter', desc: 'Eliminate at least 1 Boss enemy.', check: s => s.bosses >= 1 },
        { id: 'collector', title: 'Armory Collector', desc: 'Unlock all 4 weapons.', check: s => s.unlockedCount >= 4 },
        { id: 'score_2k', title: 'Arena Legend', desc: 'Score 2,000+ in a single run.', check: s => s.bestRunScore >= 2000 }
    ];

    const RIVAL_BOTS = [
        { name: 'Viper_X', score: 4200, kills: 38, isBot: true },
        { name: 'Kestrel_07', score: 2900, kills: 26, isBot: true },
        { name: 'NovaStrike', score: 1800, kills: 16, isBot: true },
        { name: 'ShadowFox', score: 950, kills: 9, isBot: true },
        { name: 'Recruit_99', score: 400, kills: 4, isBot: true }
    ];

    let weaponsData = {
        1: { name: 'Pistol', damage: 1, fireRate: 15, ammo: 15, maxAmmo: 15, reloadTime: 1000, speed: 10, spread: 0, unlocked: true },
        2: { name: 'SMG', damage: 0.6, fireRate: 5, ammo: 35, maxAmmo: 35, reloadTime: 1200, speed: 12, spread: 0.1, unlocked: false },
        3: { name: 'Shotgun', damage: 1.2, fireRate: 35, ammo: 8, maxAmmo: 8, reloadTime: 1800, speed: 9, spread: 0.35, pellets: 5, unlocked: false },
        4: { name: 'Sniper', damage: 4, fireRate: 50, ammo: 5, maxAmmo: 5, reloadTime: 2200, speed: 18, spread: 0, pierce: true, unlocked: false }
    };

    let currentWeaponKey = 1;
    let activeWeapon = { ...weaponsData[1] };

    let player = {
        x: canvas.width / 2,
        y: canvas.height / 2,
        radius: 16,
        speed: 4,
        hp: 100,
        maxHp: 100,
        angle: 0,
        speedLevel: 1,
        rateLevel: 1,
        isReloading: false,
        name: 'Operator'
    };

    let stats = { kills: 0, bosses: 0, matches: 0, shots: 0, unlocked: [] };
    let gameSettings = { difficulty: 'normal' };
    let bullets = [], enemyBullets = [], enemies = [], items = [], explosions = [];
    let keys = {}, mouseX = 0, mouseY = 0, isMouseDown = false;
    let score = 0, highscore = 0, runKills = 0, hitmarkerTimer = 0;
    let isGameRunning = false, isPausedFromGame = false, shootCooldownTimer = 0;
    let hasBooted = false;

    // --- AUDIO ---
    let audioCtx = null;
    function getAudioCtx() {
        if (!audioCtx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (Ctx) audioCtx = new Ctx();
        }
        if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    }

    function playSound(type) {
        const ac = getAudioCtx();
        if (!ac) return;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.connect(gain);
        gain.connect(ac.destination);
        const now = ac.currentTime;

        if (type.includes('shoot')) {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(320, now);
            osc.frequency.exponentialRampToValueAtTime(50, now + 0.1);
            gain.gain.setValueAtTime(0.16, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.1);
            osc.start(now);
            osc.stop(now + 0.1);
        } else if (type === 'reload') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(600, now);
            osc.frequency.setValueAtTime(800, now + 0.15);
            gain.gain.setValueAtTime(0.1, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.3);
            osc.start(now);
            osc.stop(now + 0.3);
        } else if (type === 'hit') {
            osc.type = 'square';
            osc.frequency.setValueAtTime(140, now);
            osc.frequency.linearRampToValueAtTime(45, now + 0.09);
            gain.gain.setValueAtTime(0.22, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.09);
            osc.start(now);
            osc.stop(now + 0.09);
        }
    }

    // --- TOAST & RANK ---
    function showToast(title, message) {
        const box = document.getElementById('toast-container');
        const el = document.createElement('div');
        el.className = 'toast';
        el.innerHTML = `<b>${title}</b>${message}`;
        box.appendChild(el);
        setTimeout(() => el.remove(), 3400);
    }

    function getRank(s) {
        if (s >= 5000) return 'Legend';
        if (s >= 2500) return 'Master';
        if (s >= 1000) return 'Elite';
        if (s >= 300) return 'Veteran';
        return 'Rookie';
    }

    function getLeaderboardEntries() {
        const entries = [
            ...RIVAL_BOTS,
            { name: `${player.name} (YOU)`, score: highscore, kills: stats.kills, isBot: false }
        ];
        return entries.sort((a, b) => b.score - a.score);
    }

    function checkAchievements(currentRunScore = 0) {
        const unlockedCount = Object.values(weaponsData).filter(w => w.unlocked).length;
        const snapshot = {
            kills: stats.kills,
            bosses: stats.bosses,
            unlockedCount,
            bestRunScore: Math.max(highscore, currentRunScore)
        };
        ACHIEVEMENTS.forEach(a => {
            if (!stats.unlocked.includes(a.id) && a.check(snapshot)) {
                stats.unlocked.push(a.id);
                showToast('ACHIEVEMENT UNLOCKED', `${a.title} — ${a.desc}`);
            }
        });
        saveGameData();
    }

    // --- STORAGE ---
    function saveGameData() {
        localStorage.setItem('survival_arena_save', JSON.stringify({
            name: player.name,
            maxHp: player.maxHp,
            speed: player.speed,
            speedLevel: player.speedLevel,
            rateLevel: player.rateLevel,
            equippedWeapon: currentWeaponKey,
            difficulty: gameSettings.difficulty,
            weapons: {
                2: weaponsData[2].unlocked,
                3: weaponsData[3].unlocked,
                4: weaponsData[4].unlocked
            },
            maxAmmo: activeWeapon.maxAmmo,
            stats
        }));
    }

    function loadGameData() {
        const raw = localStorage.getItem('survival_arena_save');
        if (!raw) return false;
        try {
            const d = JSON.parse(raw);
            player.name = d.name || 'Operator';
            player.maxHp = d.maxHp || 100;
            player.speed = d.speed || 4;
            player.speedLevel = d.speedLevel || 1;
            player.rateLevel = d.rateLevel || 1;
            gameSettings.difficulty = d.difficulty || 'normal';
            if (d.weapons) {
                weaponsData[2].unlocked = !!d.weapons[2];
                weaponsData[3].unlocked = !!d.weapons[3];
                weaponsData[4].unlocked = !!d.weapons[4];
            }
            if (d.maxAmmo) {
                Object.keys(weaponsData).forEach(k => {
                    weaponsData[k].maxAmmo = d.maxAmmo;
                    weaponsData[k].ammo = d.maxAmmo;
                });
            }
            if (d.equippedWeapon && weaponsData[d.equippedWeapon]?.unlocked) {
                currentWeaponKey = d.equippedWeapon;
            }
            activeWeapon = { ...weaponsData[currentWeaponKey] };
            if (d.stats) stats = { ...stats, ...d.stats };
            return true;
        } catch (e) {
            console.error(e);
            return false;
        }
    }

    // --- 3D GLOBE PREVIEW ---
    let globeMode = 'globe';
    let globeRotX = 0.45, globeRotY = 0, isDraggingGlobe = false, lastMouseX = 0, lastMouseY = 0;

    const charBox = document.getElementById('char-preview-box');
    charBox.addEventListener('mousedown', e => {
        if (e.target.closest('button')) return;
        isDraggingGlobe = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
    });
    window.addEventListener('mousemove', e => {
        if (!isDraggingGlobe) return;
        globeRotY += (e.clientX - lastMouseX) * 0.015;
        globeRotX -= (e.clientY - lastMouseY) * 0.015;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
    });
    window.addEventListener('mouseup', () => { isDraggingGlobe = false; });

    function setGlobeMode(mode) {
        globeMode = mode;
        document.getElementById('mode-globe-btn').classList.toggle('active', mode === 'globe');
        document.getElementById('mode-radar-btn').classList.toggle('active', mode === 'radar');
        document.getElementById('preview-caption').textContent =
            mode === 'globe' ? 'TACTICAL GLOBE 3D [DRAG TO ROTATE]' : 'RADAR SPHERE 3D [DRAG TO ROTATE]';
    }

    function drawGlobe3D() {
        charCtx.clearRect(0, 0, charCanvas.width, charCanvas.height);
        charCtx.save();
        charCtx.translate(charCanvas.width / 2, charCanvas.height / 2);

        if (!isDraggingGlobe) globeRotY += 0.012;

        const radius = 92;
        const latLines = globeMode === 'globe' ? 8 : 5;
        const lonLines = globeMode === 'globe' ? 12 : 16;

        // Latitude rings
        for (let i = 1; i < latLines; i++) {
            const lat = Math.PI * (-0.5 + i / latLines);
            const ringRadius = radius * Math.cos(lat);
            const ringY = radius * Math.sin(lat);

            charCtx.beginPath();
            for (let j = 0; j <= 32; j++) {
                const lon = (j / 32) * Math.PI * 2 + globeRotY;
                const x = ringRadius * Math.sin(lon);
                const z = ringRadius * Math.cos(lon);
                const y = ringY * Math.cos(globeRotX) - z * Math.sin(globeRotX);
                const finalZ = ringY * Math.sin(globeRotX) + z * Math.cos(globeRotX);

                const alpha = Math.max(0.14, (finalZ + radius) / (radius * 2));
                charCtx.strokeStyle = `rgba(0, 255, 135, ${alpha})`;
                charCtx.lineWidth = finalZ > 0 ? 1.4 : 0.7;
                if (j === 0) charCtx.moveTo(x, y);
                else charCtx.lineTo(x, y);
            }
            charCtx.stroke();
        }

        // Longitude rings
        for (let i = 0; i < lonLines; i++) {
            const lonOffset = (i / lonLines) * Math.PI * 2 + globeRotY;
            charCtx.beginPath();
            for (let j = 0; j <= 32; j++) {
                const lat = Math.PI * (-0.5 + j / 32);
                const x = radius * Math.cos(lat) * Math.sin(lonOffset);
                const z = radius * Math.cos(lat) * Math.cos(lonOffset);
                const ringY = radius * Math.sin(lat);
                const y = ringY * Math.cos(globeRotX) - z * Math.sin(globeRotX);
                const finalZ = ringY * Math.sin(globeRotX) + z * Math.cos(globeRotX);

                const alpha = Math.max(0.14, (finalZ + radius) / (radius * 2));
                charCtx.strokeStyle = `rgba(0, 240, 255, ${alpha})`;
                charCtx.lineWidth = finalZ > 0 ? 1.3 : 0.7;
                if (j === 0) charCtx.moveTo(x, y);
                else charCtx.lineTo(x, y);
            }
            charCtx.stroke();
        }

        // Core & outer halo
        charCtx.strokeStyle = '#00ff87';
        charCtx.lineWidth = 2;
        charCtx.beginPath();
        charCtx.arc(0, 0, radius, 0, Math.PI * 2);
        charCtx.stroke();

        if (globeMode === 'radar') {
            charCtx.fillStyle = 'rgba(0, 240, 255, 0.18)';
            charCtx.beginPath();
            charCtx.arc(0, 0, 22, 0, Math.PI * 2);
            charCtx.fill();
        }

        charCtx.restore();
        requestAnimationFrame(drawGlobe3D);
    }
    drawGlobe3D();

    // --- PRESS TO START & NAVIGATION ---
    function handlePressStart() {
        if (hasBooted) return;
        hasBooted = true;
        getAudioCtx();

        const hasSave = loadGameData();
        highscore = parseInt(localStorage.getItem('survival_arena_highscore') || '0', 10);
        setDifficulty(gameSettings.difficulty);

        document.getElementById('press-start-screen').classList.add('hidden');
        const savedOperator = localStorage.getItem('survival_arena_operator');
        if (!hasSave && !savedOperator) {
            const modal = document.getElementById('onboarding-modal');
            modal.classList.remove('hidden');
            document.getElementById('onboarding-name').focus();
        } else {
            if (savedOperator && !hasSave) player.name = savedOperator;
            updateProfileUI();
            showScreen('main-menu');
        }
    }

    function submitOnboardingName() {
        const val = document.getElementById('onboarding-name').value.trim();
        player.name = val || 'Operator';
        localStorage.setItem('survival_arena_operator', player.name);
        saveGameData();
        document.getElementById('onboarding-modal').classList.add('hidden');
        updateProfileUI();
        showScreen('main-menu');
    }

    function setDifficulty(diff) {
        gameSettings.difficulty = diff;
        document.getElementById('difficulty-main').value = diff;
        document.querySelectorAll('.diff-pill').forEach(p => {
            p.classList.toggle('active', p.dataset.diff === diff);
        });
        document.getElementById('side-diff').textContent = diff.toUpperCase();
        saveGameData();
    }

    function updateProfileUI() {
        document.getElementById('profile-name').textContent = player.name;
        document.getElementById('profile-initial').textContent = player.name.charAt(0).toUpperCase();
        document.getElementById('profile-rank').textContent = getRank(highscore);
        document.getElementById('menu-highscore').textContent = highscore;
        document.getElementById('lobby-weapon').textContent = weaponsData[currentWeaponKey].name;
        document.getElementById('side-matches').textContent = stats.matches;
        document.getElementById('side-kills').textContent = stats.kills;
        document.getElementById('side-bosses').textContent = stats.bosses;
        document.getElementById('side-ach').textContent = `${stats.unlocked.length}/${ACHIEVEMENTS.length}`;

        const lb = getLeaderboardEntries();
        const pos = lb.findIndex(item => !item.isBot) + 1;
        document.getElementById('side-rank-pos').textContent = `#${pos}`;
    }

    function promptChangeName() {
        const next = prompt('Change Operator Name:', player.name);
        if (next && next.trim()) {
            player.name = next.trim();
            localStorage.setItem('survival_arena_operator', player.name);
            saveGameData();
            updateProfileUI();
        }
    }

    function openProfileModal(tab = 'overview') {
        document.getElementById('profile-modal').classList.remove('hidden');
        switchProfileTab(tab);
    }

    function switchProfileTab(tab) {
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tab);
        });
        const container = document.getElementById('profile-tab-content');
        if (tab === 'overview') {
            container.innerHTML = `
                <div class="list-card"><div><b>Callsign &amp; Rank</b><span>${player.name} &bull; ${getRank(highscore)}</span></div><div class="badge-status">HS ${highscore}</div></div>
                <div class="list-card"><div><b>Total Eliminations</b><span>Matches: ${stats.matches} &bull; Shots: ${stats.shots}</span></div><div class="badge-status">${stats.kills} Kills</div></div>
                <div class="list-card"><div><b>Boss Takedowns</b><span>High-threat targets defeated</span></div><div class="badge-status">${stats.bosses} Bosses</div></div>
            `;
        } else if (tab === 'weapons') {
            container.innerHTML = Object.entries(weaponsData).map(([key, w]) => {
                const k = parseInt(key, 10);
                const equipped = currentWeaponKey === k;
                let actionHtml = `<span class="badge-status" style="color:#94a3b8;border-color:#334155;">LOCKED</span>`;
                if (w.unlocked && equipped) {
                    actionHtml = `<span class="badge-status">EQUIPPED</span>`;
                } else if (w.unlocked) {
                    actionHtml = `<button class="store-btn" data-equip="${k}">EQUIP</button>`;
                }
                return `<div class="list-card">
                    <div><b>[${k}] ${w.name}</b><span>DMG ${w.damage} &bull; Rate ${w.fireRate} &bull; Mag ${w.maxAmmo}</span></div>
                    ${actionHtml}
                </div>`;
            }).join('');
        } else {
            container.innerHTML = ACHIEVEMENTS.map(a => {
                const unlocked = stats.unlocked.includes(a.id);
                return `<div class="list-card ${unlocked ? 'ach-unlocked' : ''}">
                    <div><b>${a.title}</b><span>${a.desc}</span></div>
                    <span class="badge-status" style="${unlocked ? '' : 'color:#94a3b8;border-color:#334155;'}">${unlocked ? 'UNLOCKED' : 'LOCKED'}</span>
                </div>`;
            }).join('');
        }
    }

    function openLeaderboardModal() {
        const list = document.getElementById('leaderboard-list');
        const entries = getLeaderboardEntries();
        list.innerHTML = entries.map((entry, idx) => `
            <div class="list-card ${entry.isBot ? '' : 'lb-self'}">
                <div class="lb-left">
                    <div class="lb-pos">#${idx + 1}</div>
                    <div><b>${entry.name}</b><span>Rank: ${getRank(entry.score)} &bull; Kills: ${entry.kills}</span></div>
                </div>
                <div class="badge-status">${entry.score} PTS</div>
            </div>
        `).join('');
        document.getElementById('leaderboard-modal').classList.remove('hidden');
    }

    function equipWeapon(key) {
        if (!weaponsData[key]?.unlocked) return;
        currentWeaponKey = key;
        activeWeapon = { ...weaponsData[key] };
        saveGameData();
        updateProfileUI();
        updateHUD();
    }

    function resetSaveData() {
        if (!confirm('Hapus semua data profil, senjata, leaderboard lokal, dan achievement?')) return;
        localStorage.removeItem('survival_arena_save');
        localStorage.removeItem('survival_arena_highscore');
        localStorage.removeItem('survival_arena_operator');
        location.reload();
    }

    function showScreen(screenId) {
        document.querySelectorAll('.screen, .modal-screen').forEach(s => s.classList.add('hidden'));
        document.getElementById(screenId).classList.remove('hidden');
        if (screenId === 'main-menu') {
            isGameRunning = false;
            ['game-hud', 'game-instructions', 'weapon-slots', 'gameCanvas'].forEach(id => {
                document.getElementById(id).classList.add('hidden');
            });
            updateProfileUI();
        }
    }

    function closeModal(id) {
        document.getElementById(id).classList.add('hidden');
    }

    function startGame() {
        document.querySelectorAll('.screen, .modal-screen').forEach(s => s.classList.add('hidden'));
        ['game-hud', 'game-instructions', 'weapon-slots', 'gameCanvas'].forEach(id => {
            document.getElementById(id).classList.remove('hidden');
        });
        document.getElementById('hud-name').textContent = player.name;
        stats.matches++;
        saveGameData();
        resetGameVars();
        isGameRunning = true;
    }

    function openStore(inGame) {
        isPausedFromGame = inGame;
        if (inGame) isGameRunning = false;
        updateStoreUI();
        document.getElementById('store-modal').classList.remove('hidden');
    }

    function closeStore() {
        document.getElementById('store-modal').classList.add('hidden');
        if (isPausedFromGame) {
            ['game-hud', 'game-instructions', 'weapon-slots', 'gameCanvas'].forEach(id => {
                document.getElementById(id).classList.remove('hidden');
            });
            isGameRunning = true;
        } else {
            showScreen('main-menu');
        }
    }

    function updateStoreUI() {
        document.getElementById('btn-store-smg').textContent = weaponsData[2].unlocked ? 'BOUGHT' : 'UNLOCK';
        document.getElementById('btn-store-smg').disabled = weaponsData[2].unlocked;
        document.getElementById('desc-smg').textContent = `Status: ${weaponsData[2].unlocked ? 'Unlocked' : 'Locked'} | Fire Rate: ${weaponsData[2].fireRate}`;

        document.getElementById('btn-store-shotgun').textContent = weaponsData[3].unlocked ? 'BOUGHT' : 'UNLOCK';
        document.getElementById('btn-store-shotgun').disabled = weaponsData[3].unlocked;
        document.getElementById('desc-shotgun').textContent = `Status: ${weaponsData[3].unlocked ? 'Unlocked' : 'Locked'} | Spread: ${weaponsData[3].spread}`;

        document.getElementById('btn-store-sniper').textContent = weaponsData[4].unlocked ? 'BOUGHT' : 'UNLOCK';
        document.getElementById('btn-store-sniper').disabled = weaponsData[4].unlocked;
        document.getElementById('desc-sniper').textContent = `Status: ${weaponsData[4].unlocked ? 'Unlocked' : 'Locked'} | Dmg: ${weaponsData[4].damage}`;

        document.getElementById('desc-rate').textContent = `Active Weapon Fire Rate Level ${player.rateLevel}`;
        document.getElementById('desc-hp').textContent = `Current Max HP: ${player.maxHp} HP (+30 HP)`;
        document.getElementById('desc-speed').textContent = `Movement Speed Level ${player.speedLevel}/4 (+1 Speed)`;
        document.getElementById('btn-store-speed').disabled = player.speedLevel >= 4;
        document.getElementById('desc-ammo').textContent = `Current Max Ammo: ${activeWeapon.maxAmmo} (+10 Ammo)`;
    }

    function buyItem(type) {
        if (type === 'smg') weaponsData[2].unlocked = true;
        if (type === 'shotgun') weaponsData[3].unlocked = true;
        if (type === 'sniper') weaponsData[4].unlocked = true;
        if (type === 'rate') {
            player.rateLevel++;
            Object.keys(weaponsData).forEach(k => {
                weaponsData[k].fireRate = Math.max(2, weaponsData[k].fireRate - 2);
            });
            activeWeapon.fireRate = weaponsData[currentWeaponKey].fireRate;
        }
        if (type === 'hp') {
            player.maxHp += 30;
            player.hp = player.maxHp;
        }
        if (type === 'speed' && player.speedLevel < 4) {
            player.speed += 1;
            player.speedLevel++;
        }
        if (type === 'ammo') {
            Object.keys(weaponsData).forEach(k => {
                weaponsData[k].maxAmmo += 10;
                weaponsData[k].ammo = weaponsData[k].maxAmmo;
            });
            activeWeapon.maxAmmo += 10;
            activeWeapon.ammo = activeWeapon.maxAmmo;
        }
        checkAchievements(score);
        saveGameData();
        updateStoreUI();
        updateHUD();
    }

    // --- EVENT BINDINGS ---
    const pressScreen = document.getElementById('press-start-screen');
    pressScreen.addEventListener('click', handlePressStart);
    pressScreen.addEventListener('touchstart', handlePressStart, { passive: true });
    window.addEventListener('keydown', e => {
        if (!hasBooted) {
            handlePressStart();
            return;
        }
        if (e.key === 'Enter' && !document.getElementById('onboarding-modal').classList.contains('hidden')) {
            submitOnboardingName();
        }
    });

    document.getElementById('onboarding-submit-btn').addEventListener('click', submitOnboardingName);
    document.getElementById('top-profile-btn').addEventListener('click', () => openProfileModal('overview'));
    document.getElementById('top-edit-name-btn').addEventListener('click', promptChangeName);
    document.getElementById('menu-profile-btn').addEventListener('click', () => openProfileModal('weapons'));
    document.getElementById('menu-leaderboard-btn').addEventListener('click', openLeaderboardModal);
    document.getElementById('start-btn').addEventListener('click', startGame);
    document.getElementById('main-store-btn').addEventListener('click', () => openStore(false));
    document.getElementById('settings-btn').addEventListener('click', () => document.getElementById('settings-modal').classList.remove('hidden'));
    document.getElementById('about-btn').addEventListener('click', () => document.getElementById('about-modal').classList.remove('hidden'));
    document.getElementById('open-store-btn').addEventListener('click', () => openStore(true));
    document.getElementById('hud-menu-btn').addEventListener('click', () => showScreen('main-menu'));
    document.getElementById('restart-btn').addEventListener('click', restartGame);
    document.getElementById('gameover-menu-btn').addEventListener('click', () => showScreen('main-menu'));
    document.getElementById('close-profile-btn').addEventListener('click', () => closeModal('profile-modal'));
    document.getElementById('close-leaderboard-btn').addEventListener('click', () => closeModal('leaderboard-modal'));
    document.getElementById('close-settings-btn').addEventListener('click', () => closeModal('settings-modal'));
    document.getElementById('close-store-btn').addEventListener('click', closeStore);
    document.getElementById('close-about-btn').addEventListener('click', () => closeModal('about-modal'));
    document.getElementById('reset-save-btn').addEventListener('click', resetSaveData);
    document.getElementById('difficulty-main').addEventListener('change', e => setDifficulty(e.target.value));
    document.getElementById('mode-globe-btn').addEventListener('click', () => setGlobeMode('globe'));
    document.getElementById('mode-radar-btn').addEventListener('click', () => setGlobeMode('radar'));

    document.querySelectorAll('.diff-pill').forEach(btn => {
        btn.addEventListener('click', () => setDifficulty(btn.dataset.diff));
    });
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => switchProfileTab(btn.dataset.tab));
    });
    document.querySelectorAll('[data-buy]').forEach(btn => {
        btn.addEventListener('click', () => buyItem(btn.dataset.buy));
    });
    document.getElementById('profile-tab-content').addEventListener('click', e => {
        const eqBtn = e.target.closest('[data-equip]');
        if (eqBtn) {
            const k = parseInt(eqBtn.dataset.equip, 10);
            equipWeapon(k);
            switchProfileTab('weapons');
        }
    });

    // --- GAMEPLAY INPUT & LOOP ---
    window.addEventListener('keydown', e => {
        const kLower = e.key.toLowerCase();
        keys[kLower] = true;
        if (kLower === 'r' && !player.isReloading && isGameRunning) reloadWeapon();
        if (kLower === 'b' && (isGameRunning || !document.getElementById('store-modal').classList.contains('hidden'))) {
            if (isGameRunning) openStore(true);
            else closeStore();
        }
        if (['1', '2', '3', '4'].includes(e.key) && isGameRunning && !player.isReloading) {
            const k = parseInt(e.key, 10);
            if (weaponsData[k].unlocked) equipWeapon(k);
        }
    });
    window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

    canvas.addEventListener('mousemove', e => {
        const rect = canvas.getBoundingClientRect();
        mouseX = e.clientX - rect.left;
        mouseY = e.clientY - rect.top;
    });
    canvas.addEventListener('mousedown', e => { if (e.button === 0) isMouseDown = true; });
    window.addEventListener('mouseup', e => { if (e.button === 0) isMouseDown = false; });

    function reloadWeapon() {
        player.isReloading = true;
        playSound('reload');
        setTimeout(() => {
            if (isGameRunning) {
                activeWeapon.ammo = activeWeapon.maxAmmo;
                player.isReloading = false;
                updateHUD();
            }
        }, activeWeapon.reloadTime);
    }

    function spawnEnemy() {
        if (!isGameRunning) return;
        const edge = Math.floor(Math.random() * 4);
        let ex = Math.random() * canvas.width, ey = -25;
        if (edge === 1) { ex = canvas.width + 25; ey = Math.random() * canvas.height; }
        else if (edge === 2) { ey = canvas.height + 25; }
        else if (edge === 3) { ex = -25; ey = Math.random() * canvas.height; }

        const speedMult = gameSettings.difficulty === 'hard' ? 1.4 : (gameSettings.difficulty === 'easy' ? 0.75 : 1.0);
        const isBoss = Math.random() < 0.15;
        enemies.push({
            x: ex,
            y: ey,
            radius: isBoss ? 24 : 14,
            speed: (isBoss ? 1.2 : 1.9) * speedMult,
            hp: isBoss ? 6 : 2,
            maxHp: isBoss ? 6 : 2,
            isBoss,
            shootCooldown: Math.random() * 70 + 50
        });
    }

    function spawnItem() {
        if (!isGameRunning) return;
        items.push({
            x: Math.random() * (canvas.width - 60) + 30,
            y: Math.random() * (canvas.height - 60) + 30,
            radius: 10,
            type: Math.random() < 0.5 ? 'medkit' : 'ammo'
        });
    }

    setInterval(spawnEnemy, 1000);
    setInterval(spawnItem, 12000);

    function resetGameVars() {
        player.x = canvas.width / 2;
        player.y = canvas.height / 2;
        player.hp = player.maxHp;
        player.isReloading = false;
        score = 0;
        runKills = 0;
        hitmarkerTimer = 0;
        bullets = [];
        enemyBullets = [];
        enemies = [];
        items = [];
        explosions = [];
        activeWeapon = { ...weaponsData[currentWeaponKey] };
        updateHUD();
    }

    function updateHUD() {
        document.getElementById('hud-weapon').textContent = activeWeapon.name;
        document.getElementById('max-ammo').textContent = activeWeapon.maxAmmo;
        document.getElementById('hud-kills').textContent = runKills;
        document.getElementById('weapon-slots').innerHTML = [1, 2, 3, 4].map(k => {
            const w = weaponsData[k];
            return `<div class="slot-chip ${currentWeaponKey === k ? 'active' : ''} ${!w.unlocked ? 'locked' : ''}">[${k}] ${w.name}</div>`;
        }).join('');
    }

    function createExplosion(x, y, isBoss) {
        const count = isBoss ? 18 : 8;
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = Math.random() * 4 + 1;
            explosions.push({
                x,
                y,
                vx: Math.cos(a) * sp,
                vy: Math.sin(a) * sp,
                radius: Math.random() * 3 + 2,
                alpha: 1,
                color: isBoss ? '#9d4edd' : '#ff4500'
            });
        }
    }

    function update() {
        if (!isGameRunning) return;
        if (hitmarkerTimer > 0) hitmarkerTimer--;

        if (keys['w'] && player.y > player.radius) player.y -= player.speed;
        if (keys['s'] && player.y < canvas.height - player.radius) player.y += player.speed;
        if (keys['a'] && player.x > player.radius) player.x -= player.speed;
        if (keys['d'] && player.x < canvas.width - player.radius) player.x += player.speed;

        player.angle = Math.atan2(mouseY - player.y, mouseX - player.x);
        if (shootCooldownTimer > 0) shootCooldownTimer--;

        if (isMouseDown && !player.isReloading && shootCooldownTimer === 0) {
            if (activeWeapon.ammo > 0) {
                activeWeapon.ammo--;
                shootCooldownTimer = activeWeapon.fireRate;
                stats.shots++;
                playSound(`shoot_${activeWeapon.name}`);

                const pellets = activeWeapon.name === 'Shotgun' ? activeWeapon.pellets : 1;
                for (let p = 0; p < pellets; p++) {
                    const sa = player.angle + (Math.random() - 0.5) * activeWeapon.spread;
                    bullets.push({
                        x: player.x,
                        y: player.y,
                        prevX: player.x,
                        prevY: player.y,
                        vx: Math.cos(sa) * activeWeapon.speed,
                        vy: Math.sin(sa) * activeWeapon.speed,
                        radius: activeWeapon.name === 'Sniper' ? 5 : 3.5,
                        damage: activeWeapon.damage,
                        pierce: !!activeWeapon.pierce && pellets === 1
                    });
                }
            } else {
                reloadWeapon();
            }
        }

        for (let i = bullets.length - 1; i >= 0; i--) {
            const b = bullets[i];
            b.prevX = b.x;
            b.prevY = b.y;
            b.x += b.vx;
            b.y += b.vy;
            if (b.x < 0 || b.x > canvas.width || b.y < 0 || b.y > canvas.height) {
                bullets.splice(i, 1);
                continue;
            }
            for (let j = enemies.length - 1; j >= 0; j--) {
                const en = enemies[j];
                if (Math.hypot(b.x - en.x, b.y - en.y) < b.radius + en.radius) {
                    en.hp -= b.damage;
                    hitmarkerTimer = 6;
                    if (!b.pierce) bullets.splice(i, 1);
                    if (en.hp <= 0) {
                        createExplosion(en.x, en.y, en.isBoss);
                        enemies.splice(j, 1);
                        score += en.isBoss ? 300 : 100;
                        runKills++;
                        stats.kills++;
                        if (en.isBoss) stats.bosses++;
                        checkAchievements(score);
                        playSound('hit');
                    }
                    break;
                }
            }
        }

        for (let i = enemyBullets.length - 1; i >= 0; i--) {
            const eb = enemyBullets[i];
            eb.x += eb.vx;
            eb.y += eb.vy;
            if (eb.x < 0 || eb.x > canvas.width || eb.y < 0 || eb.y > canvas.height) {
                enemyBullets.splice(i, 1);
                continue;
            }
            if (Math.hypot(eb.x - player.x, eb.y - player.y) < eb.radius + player.radius) {
                player.hp -= gameSettings.difficulty === 'hard' ? 12 : 6;
                enemyBullets.splice(i, 1);
                checkGameOver();
            }
        }

        for (let i = explosions.length - 1; i >= 0; i--) {
            const ex = explosions[i];
            ex.x += ex.vx;
            ex.y += ex.vy;
            ex.alpha -= 0.03;
            if (ex.alpha <= 0) explosions.splice(i, 1);
        }

        for (let i = items.length - 1; i >= 0; i--) {
            const item = items[i];
            if (Math.hypot(player.x - item.x, player.y - item.y) < player.radius + item.radius) {
                if (item.type === 'medkit') player.hp = Math.min(player.maxHp, player.hp + 30);
                else activeWeapon.ammo = activeWeapon.maxAmmo;
                items.splice(i, 1);
            }
        }

        for (let i = enemies.length - 1; i >= 0; i--) {
            const en = enemies[i];
            const a = Math.atan2(player.y - en.y, player.x - en.x);
            en.x += Math.cos(a) * en.speed;
            en.y += Math.sin(a) * en.speed;

            if (gameSettings.difficulty !== 'easy') {
                en.shootCooldown--;
                if (en.shootCooldown <= 0) {
                    en.shootCooldown = gameSettings.difficulty === 'hard' ? 85 : 135;
                    enemyBullets.push({
                        x: en.x,
                        y: en.y,
                        vx: Math.cos(a) * 4.5,
                        vy: Math.sin(a) * 4.5,
                        radius: 4
                    });
                }
            }

            if (Math.hypot(player.x - en.x, player.y - en.y) < player.radius + en.radius) {
                player.hp -= (en.isBoss ? 1.5 : 0.6);
                checkGameOver();
            }
        }

        document.getElementById('score').textContent = score;
        document.getElementById('hud-kills').textContent = runKills;
        document.getElementById('hp').textContent = Math.ceil(player.hp);
        document.getElementById('ammo').textContent = player.isReloading ? 'RELOAD' : activeWeapon.ammo;
    }

    function checkGameOver() {
        if (player.hp <= 0) {
            player.hp = 0;
            isGameRunning = false;
            if (score > highscore) {
                highscore = score;
                localStorage.setItem('survival_arena_highscore', highscore);
            }
            checkAchievements(score);
            saveGameData();

            document.getElementById('final-name').textContent = player.name;
            document.getElementById('final-score').textContent = score;
            document.getElementById('final-kills').textContent = runKills;
            document.getElementById('final-highscore').textContent = highscore;

            ['game-hud', 'game-instructions', 'weapon-slots', 'gameCanvas'].forEach(id => {
                document.getElementById(id).classList.add('hidden');
            });
            document.getElementById('game-over-screen').classList.remove('hidden');
        }
    }

    function draw() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!isGameRunning) return;

        items.forEach(item => {
            ctx.fillStyle = item.type === 'medkit' ? '#00ff87' : '#00f0ff';
            ctx.beginPath();
            ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
            ctx.fill();
        });

        bullets.forEach(b => {
            ctx.strokeStyle = '#00f0ff';
            ctx.lineWidth = b.radius;
            ctx.beginPath();
            ctx.moveTo(b.prevX, b.prevY);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.radius * 0.7, 0, Math.PI * 2);
            ctx.fill();
        });

        enemyBullets.forEach(eb => {
            ctx.fillStyle = '#ff2a6d';
            ctx.beginPath();
            ctx.arc(eb.x, eb.y, eb.radius, 0, Math.PI * 2);
            ctx.fill();
        });

        explosions.forEach(ex => {
            ctx.fillStyle = ex.color;
            ctx.globalAlpha = ex.alpha;
            ctx.beginPath();
            ctx.arc(ex.x, ex.y, ex.radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        });

        ctx.save();
        ctx.translate(player.x, player.y);
        ctx.rotate(player.angle);
        ctx.fillStyle = '#00ff87';
        ctx.beginPath();
        ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, -3, 20, 6);
        ctx.restore();

        enemies.forEach(en => {
            ctx.fillStyle = en.isBoss ? '#9d4edd' : '#ff4500';
            ctx.beginPath();
            ctx.arc(en.x, en.y, en.radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(en.x - 12, en.y - en.radius - 8, 24 * (en.hp / en.maxHp), 3);
        });

        if (hitmarkerTimer > 0) {
            ctx.strokeStyle = '#ffea00';
            ctx.lineWidth = 2;
            const g = 5, l = 11;
            [[g, g, l, l], [-g, -g, -l, -l], [g, -g, l, -l], [-g, g, -l, l]].forEach(([x1, y1, x2, y2]) => {
                ctx.beginPath();
                ctx.moveTo(mouseX + x1, mouseY + y1);
                ctx.lineTo(mouseX + x2, mouseY + y2);
                ctx.stroke();
            });
        }
    }

    function loop() {
        update();
        draw();
        requestAnimationFrame(loop);
    }

    function restartGame() {
        document.getElementById('game-over-screen').classList.add('hidden');
        ['game-hud', 'game-instructions', 'weapon-slots', 'gameCanvas'].forEach(id => {
            document.getElementById(id).classList.remove('hidden');
        });
        stats.matches++;
        saveGameData();
        resetGameVars();
        isGameRunning = true;
    }

    loop();
});
