document.addEventListener('DOMContentLoaded', () => {
    if (!window.THREE) {
        alert('Three.js gagal dimuat. Periksa koneksi internet untuk CDN Three.js.');
        return;
    }

    const arenaContainer = document.getElementById('arena-container');
    const charCanvas = document.getElementById('charCanvas');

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
        1: { name: 'Pistol', damage: 1, fireRate: 14, ammo: 15, maxAmmo: 15, reloadTime: 1000, speed: 46, spread: 0.01, unlocked: true },
        2: { name: 'SMG', damage: 0.65, fireRate: 5, ammo: 35, maxAmmo: 35, reloadTime: 1200, speed: 52, spread: 0.07, unlocked: false },
        3: { name: 'Shotgun', damage: 1.2, fireRate: 34, ammo: 8, maxAmmo: 8, reloadTime: 1800, speed: 42, spread: 0.22, pellets: 5, unlocked: false },
        4: { name: 'Sniper', damage: 4.5, fireRate: 48, ammo: 5, maxAmmo: 5, reloadTime: 2200, speed: 78, spread: 0.002, pierce: true, unlocked: false }
    };

    let currentWeaponKey = 1;
    let activeWeapon = { ...weaponsData[1] };

    let player = {
        x: 0, y: 0, z: 0, vy: 0,
        radius: 0.9, speed: 12,
        hp: 100, maxHp: 100,
        yaw: 0, pitch: 0.14,
        speedLevel: 1, rateLevel: 1,
        isReloading: false, isADS: false,
        dashCooldown: 0, dashTimer: 0,
        name: 'Operator'
    };

    let stats = { kills: 0, bosses: 0, matches: 0, shots: 0, unlocked: [] };
    let gameSettings = { difficulty: 'normal' };
    let score = 0, highscore = 0, runKills = 0;
    let isGameRunning = false, isPausedFromGame = false, hasBooted = false;
    let shootCooldown = 0, enemySpawnTimer = 0, itemSpawnTimer = 0, walkPhase = 0;
    let keys = {}, isMouseDown = false, isPointerLocked = false;

    // --- AUDIO ---
    let audioCtx = null;
    function getAudioCtx() {
        if (!audioCtx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (Ctx) audioCtx = new Ctx();
        }
        if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        return audioCtx;
    }

    function playSound(type) {
        const ac = getAudioCtx();
        if (!ac) return;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.connect(gain); gain.connect(ac.destination);
        const now = ac.currentTime;
        if (type.includes('shoot')) {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(340, now);
            osc.frequency.exponentialRampToValueAtTime(55, now + 0.09);
            gain.gain.setValueAtTime(0.14, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.09);
            osc.start(now); osc.stop(now + 0.09);
        } else if (type === 'reload') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(580, now);
            osc.frequency.setValueAtTime(840, now + 0.14);
            gain.gain.setValueAtTime(0.1, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.28);
            osc.start(now); osc.stop(now + 0.28);
        } else if (type === 'hit') {
            osc.type = 'square';
            osc.frequency.setValueAtTime(160, now);
            osc.frequency.linearRampToValueAtTime(45, now + 0.08);
            gain.gain.setValueAtTime(0.18, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.08);
            osc.start(now); osc.stop(now + 0.08);
        }
    }

    // --- TOAST, RANK, LEADERBOARD, ACHIEVEMENTS ---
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
        return [
            ...RIVAL_BOTS,
            { name: `${player.name} (YOU)`, score: highscore, kills: stats.kills, isBot: false }
        ].sort((a, b) => b.score - a.score);
    }

    function checkAchievements(currentRunScore = 0) {
        const unlockedCount = Object.values(weaponsData).filter(w => w.unlocked).length;
        const snapshot = { kills: stats.kills, bosses: stats.bosses, unlockedCount, bestRunScore: Math.max(highscore, currentRunScore) };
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
            name: player.name, maxHp: player.maxHp, speed: player.speed,
            speedLevel: player.speedLevel, rateLevel: player.rateLevel,
            equippedWeapon: currentWeaponKey, difficulty: gameSettings.difficulty,
            weapons: { 2: weaponsData[2].unlocked, 3: weaponsData[3].unlocked, 4: weaponsData[4].unlocked },
            maxAmmo: activeWeapon.maxAmmo, stats
        }));
    }

    function loadGameData() {
        const raw = localStorage.getItem('survival_arena_save');
        if (!raw) return false;
        try {
            const d = JSON.parse(raw);
            player.name = d.name || 'Operator';
            player.maxHp = d.maxHp || 100;
            player.speed = d.speed || 12;
            player.speedLevel = d.speedLevel || 1;
            player.rateLevel = d.rateLevel || 1;
            gameSettings.difficulty = d.difficulty || 'normal';
            if (d.weapons) {
                weaponsData[2].unlocked = !!d.weapons[2];
                weaponsData[3].unlocked = !!d.weapons[3];
                weaponsData[4].unlocked = !!d.weapons[4];
            }
            if (d.maxAmmo) {
                Object.keys(weaponsData).forEach(k => { weaponsData[k].maxAmmo = d.maxAmmo; weaponsData[k].ammo = d.maxAmmo; });
            }
            if (d.equippedWeapon && weaponsData[d.equippedWeapon]?.unlocked) currentWeaponKey = d.equippedWeapon;
            activeWeapon = { ...weaponsData[currentWeaponKey] };
            if (d.stats) stats = { ...stats, ...d.stats };
            return true;
        } catch (e) { console.error(e); return false; }
    }

    // --- LOW-POLY OPERATOR 3D BUILDER ---
    function createLowPolyOperator(isEnemy = false, isBoss = false) {
        const group = new THREE.Group();
        const bodyColor = isEnemy ? (isBoss ? 0x9d4edd : 0xff4500) : 0x00ff87;
        const armorColor = isEnemy ? 0x2a1426 : 0x16293d;
        const visorColor = isEnemy ? 0xff2a6d : 0x00f0ff;

        const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.45, metalness: 0.25 });
        const armorMat = new THREE.MeshStandardMaterial({ color: armorColor, roughness: 0.6, metalness: 0.4 });
        const visorMat = new THREE.MeshStandardMaterial({ color: visorColor, emissive: visorColor, emissiveIntensity: 0.4 });

        const torso = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.35, 0.65), bodyMat);
        torso.position.y = 1.65;
        torso.castShadow = true;
        group.add(torso);

        const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.75), armorMat);
        head.position.y = 2.75;
        head.castShadow = true;
        group.add(head);

        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.14), visorMat);
        visor.position.set(0, 2.78, 0.36);
        group.add(visor);

        const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.0, 0.45), armorMat);
        leftLeg.position.set(-0.3, 0.5, 0);
        leftLeg.castShadow = true;
        group.add(leftLeg);

        const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.0, 0.45), armorMat);
        rightLeg.position.set(0.3, 0.5, 0);
        rightLeg.castShadow = true;
        group.add(rightLeg);

        const gunGroup = new THREE.Group();
        const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 1.25), new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.3 }));
        receiver.position.set(0, 0, 0.45);
        gunGroup.add(receiver);
        gunGroup.position.set(0.68, 1.72, 0.22);
        gunGroup.userData = { receiver };
        group.add(gunGroup);

        const scale = isBoss ? 1.85 : 1.0;
        group.scale.set(scale, scale, scale);
        group.userData = { leftLeg, rightLeg, gunGroup, receiver };
        return group;
    }

    function applyWeaponVisual(gunGroup, weaponKey) {
        const lenMap = { 1: 0.9, 2: 1.25, 3: 1.45, 4: 1.95 };
        const colorMap = { 1: 0x94a3b8, 2: 0x00f0ff, 3: 0xffea00, 4: 0x00ff87 };
        const receiver = gunGroup?.userData?.receiver;
        if (!receiver) return;
        receiver.scale.z = (lenMap[weaponKey] || 1) / 1.25;
        receiver.material.color.setHex(colorMap[weaponKey] || 0x94a3b8);
    }

    // --- LOBBY 3D PREVIEW RENDERER ---
    const previewScene = new THREE.Scene();
    const previewCamera = new THREE.PerspectiveCamera(42, charCanvas.width / charCanvas.height, 0.1, 100);
    previewCamera.position.set(0, 2.2, 6.2);
    previewCamera.lookAt(0, 1.65, 0);

    let previewRenderer = null;
    try {
        previewRenderer = new THREE.WebGLRenderer({ canvas: charCanvas, antialias: true, alpha: true });
        previewRenderer.setSize(charCanvas.width, charCanvas.height);
    } catch (e) {
        console.warn('Preview WebGLRenderer unavailable:', e);
    }

    previewScene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const pDir = new THREE.DirectionalLight(0x00f0ff, 1.4);
    pDir.position.set(4, 7, 5);
    previewScene.add(pDir);

    const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(1.75, 1.95, 0.22, 24),
        new THREE.MeshStandardMaterial({ color: 0x111e2f, emissive: 0x00ff87, emissiveIntensity: 0.25 })
    );
    pedestal.position.y = -0.1;
    previewScene.add(pedestal);

    const lobbyOperator = createLowPolyOperator(false, false);
    previewScene.add(lobbyOperator);

    let isDraggingPreview = false, prevX = 0;
    const charBox = document.getElementById('char-preview-box');
    charBox.addEventListener('mousedown', e => { isDraggingPreview = true; prevX = e.clientX; });
    window.addEventListener('mousemove', e => {
        if (!isDraggingPreview) return;
        lobbyOperator.rotation.y += (e.clientX - prevX) * 0.015;
        prevX = e.clientX;
    });
    window.addEventListener('mouseup', () => { isDraggingPreview = false; });

    // --- 3D ARENA SCENE ---
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070d19);
    scene.fog = new THREE.FogExp2(0x070d19, 0.012);

    const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 260);
    let renderer = null;
    try {
        renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.shadowMap.enabled = true;
        arenaContainer.appendChild(renderer.domElement);
    } catch (e) {
        console.warn('Arena WebGLRenderer unavailable:', e);
    }

    scene.add(new THREE.AmbientLight(0x94a3b8, 0.8));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
    dirLight.position.set(28, 45, 22);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(110, 110),
        new THREE.MeshStandardMaterial({ color: 0x0e1a2b, roughness: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(110, 44, 0x00ff87, 0x1b263b);
    grid.position.y = 0.02;
    scene.add(grid);

    const obstacles = [];
    const coverCoords = [
        [-12, -10, 5, 4, 5], [14, -8, 6, 5, 4], [-15, 13, 4, 3.5, 6],
        [12, 15, 5, 4, 5], [0, -20, 9, 4.5, 3], [0, 21, 8, 4, 3]
    ];
    coverCoords.forEach(([x, z, w, h, d]) => {
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(w, h, d),
            new THREE.MeshStandardMaterial({ color: 0x182a42, roughness: 0.7 })
        );
        mesh.position.set(x, h / 2, z);
        mesh.castShadow = true; mesh.receiveShadow = true;
        scene.add(mesh);
        obstacles.push({ x, z, hw: w / 2, hd: d / 2, h });
    });

    const playerMesh = createLowPolyOperator(false, false);
    scene.add(playerMesh);

    let bullets = [], enemyBullets = [], enemies = [], items = [], particles = [];

    function syncWeaponVisuals() {
        applyWeaponVisual(lobbyOperator.userData.gunGroup, currentWeaponKey);
        applyWeaponVisual(playerMesh.userData.gunGroup, currentWeaponKey);
    }

    // --- UI & FLOW ---
    function showScreen(screenId) {
        document.querySelectorAll('.screen, .modal-screen').forEach(s => s.classList.add('hidden'));
        document.getElementById(screenId).classList.remove('hidden');
        if (screenId === 'main-menu') {
            isGameRunning = false;
            if (document.pointerLockElement) document.exitPointerLock();
            ['game-hud', 'game-instructions', 'weapon-slots', 'crosshair', 'pointer-hint', 'arena-container'].forEach(id => {
                document.getElementById(id).classList.add('hidden');
            });
            updateProfileUI();
        }
    }

    function closeModal(id) { document.getElementById(id).classList.add('hidden'); }

    function handlePressStart() {
        if (hasBooted) return;
        hasBooted = true;
        getAudioCtx();
        const hasSave = loadGameData();
        highscore = parseInt(localStorage.getItem('survival_arena_highscore') || '0', 10);
        setDifficulty(gameSettings.difficulty);
        syncWeaponVisuals();
        document.getElementById('press-start-screen').classList.add('hidden');
        const savedName = localStorage.getItem('survival_arena_operator');
        if (!hasSave && !savedName) {
            document.getElementById('onboarding-modal').classList.remove('hidden');
            document.getElementById('onboarding-name').focus();
        } else {
            if (savedName && !hasSave) player.name = savedName;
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
        document.querySelectorAll('.diff-pill').forEach(p => p.classList.toggle('active', p.dataset.diff === diff));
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
        const pos = getLeaderboardEntries().findIndex(item => !item.isBot) + 1;
        document.getElementById('side-rank-pos').textContent = `#${pos}`;
    }

    function promptChangeName() {
        const next = prompt('Change Operator Name:', player.name);
        if (next && next.trim()) {
            player.name = next.trim();
            localStorage.setItem('survival_arena_operator', player.name);
            saveGameData(); updateProfileUI();
        }
    }

    function openProfileModal(tab = 'overview') {
        document.getElementById('profile-modal').classList.remove('hidden');
        switchProfileTab(tab);
    }

    function switchProfileTab(tab) {
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === tab));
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
                const action = !w.unlocked ? `<span class="badge-status" style="color:#94a3b8;border-color:#334155;">LOCKED</span>`
                    : equipped ? `<span class="badge-status">EQUIPPED</span>`
                    : `<button class="store-btn" data-equip="${k}">EQUIP</button>`;
                return `<div class="list-card"><div><b>[${k}] ${w.name}</b><span>DMG ${w.damage} &bull; Rate ${w.fireRate} &bull; Mag ${w.maxAmmo}</span></div>${action}</div>`;
            }).join('');
        } else {
            container.innerHTML = ACHIEVEMENTS.map(a => {
                const unlocked = stats.unlocked.includes(a.id);
                return `<div class="list-card ${unlocked ? 'ach-unlocked' : ''}"><div><b>${a.title}</b><span>${a.desc}</span></div><span class="badge-status" style="${unlocked ? '' : 'color:#94a3b8;border-color:#334155;'}">${unlocked ? 'UNLOCKED' : 'LOCKED'}</span></div>`;
            }).join('');
        }
    }

    function openLeaderboardModal() {
        document.getElementById('leaderboard-list').innerHTML = getLeaderboardEntries().map((entry, idx) => `
            <div class="list-card ${entry.isBot ? '' : 'lb-self'}">
                <div class="lb-left"><div class="lb-pos">#${idx + 1}</div><div><b>${entry.name}</b><span>Rank: ${getRank(entry.score)} &bull; Kills: ${entry.kills}</span></div></div>
                <div class="badge-status">${entry.score} PTS</div>
            </div>
        `).join('');
        document.getElementById('leaderboard-modal').classList.remove('hidden');
    }

    function equipWeapon(key) {
        if (!weaponsData[key]?.unlocked) return;
        currentWeaponKey = key;
        activeWeapon = { ...weaponsData[key] };
        syncWeaponVisuals();
        saveGameData(); updateProfileUI(); updateHUD();
    }

    function resetSaveData() {
        if (!confirm('Hapus semua save data lokal?')) return;
        localStorage.removeItem('survival_arena_save');
        localStorage.removeItem('survival_arena_highscore');
        localStorage.removeItem('survival_arena_operator');
        location.reload();
    }

    function clearArenaEntities() {
        [...bullets, ...enemyBullets, ...enemies, ...items, ...particles].forEach(o => scene.remove(o.mesh || o));
        bullets = []; enemyBullets = []; enemies = []; items = []; particles = [];
    }

    function startGame() {
        document.querySelectorAll('.screen, .modal-screen').forEach(s => s.classList.add('hidden'));
        ['game-hud', 'game-instructions', 'weapon-slots', 'crosshair', 'arena-container'].forEach(id => {
            document.getElementById(id).classList.remove('hidden');
        });
        document.getElementById('hud-name').textContent = player.name;
        stats.matches++; saveGameData();
        resetGameVars();
        isGameRunning = true;
        requestArenaPointerLock();
    }

    function requestArenaPointerLock() {
        if (arenaContainer.requestPointerLock) {
            arenaContainer.requestPointerLock();
        }
    }

    function openStore(inGame) {
        isPausedFromGame = inGame;
        if (inGame) { isGameRunning = false; if (document.pointerLockElement) document.exitPointerLock(); }
        updateStoreUI();
        document.getElementById('store-modal').classList.remove('hidden');
    }

    function closeStore() {
        document.getElementById('store-modal').classList.add('hidden');
        if (isPausedFromGame) {
            ['game-hud', 'game-instructions', 'weapon-slots', 'crosshair', 'arena-container'].forEach(id => {
                document.getElementById(id).classList.remove('hidden');
            });
            isGameRunning = true;
            requestArenaPointerLock();
        } else showScreen('main-menu');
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
        document.getElementById('desc-speed').textContent = `Movement Speed Level ${player.speedLevel}/4 (+2 Speed)`;
        document.getElementById('btn-store-speed').disabled = player.speedLevel >= 4;
        document.getElementById('desc-ammo').textContent = `Current Max Ammo: ${activeWeapon.maxAmmo} (+10 Ammo)`;
    }

    function buyItem(type) {
        if (type === 'smg') weaponsData[2].unlocked = true;
        if (type === 'shotgun') weaponsData[3].unlocked = true;
        if (type === 'sniper') weaponsData[4].unlocked = true;
        if (type === 'rate') {
            player.rateLevel++;
            Object.keys(weaponsData).forEach(k => weaponsData[k].fireRate = Math.max(2, weaponsData[k].fireRate - 2));
            activeWeapon.fireRate = weaponsData[currentWeaponKey].fireRate;
        }
        if (type === 'hp') { player.maxHp += 30; player.hp = player.maxHp; }
        if (type === 'speed' && player.speedLevel < 4) { player.speed += 2; player.speedLevel++; }
        if (type === 'ammo') {
            Object.keys(weaponsData).forEach(k => { weaponsData[k].maxAmmo += 10; weaponsData[k].ammo = weaponsData[k].maxAmmo; });
            activeWeapon.maxAmmo += 10; activeWeapon.ammo = activeWeapon.maxAmmo;
        }
        syncWeaponVisuals(); checkAchievements(score); saveGameData(); updateStoreUI(); updateHUD();
    }

    // --- EVENTS ---
    const pressScreen = document.getElementById('press-start-screen');
    pressScreen.addEventListener('click', handlePressStart);
    pressScreen.addEventListener('touchstart', handlePressStart, { passive: true });
    window.addEventListener('keydown', e => {
        if (!hasBooted) { handlePressStart(); return; }
        const k = e.key.toLowerCase();
        keys[k] = true;
        if (e.key === 'Enter' && !document.getElementById('onboarding-modal').classList.contains('hidden')) submitOnboardingName();
        if (k === 'r' && !player.isReloading && isGameRunning) reloadWeapon();
        if (k === 'b' && (isGameRunning || !document.getElementById('store-modal').classList.contains('hidden'))) {
            isGameRunning ? openStore(true) : closeStore();
        }
        if (['1', '2', '3', '4'].includes(e.key) && isGameRunning && !player.isReloading) equipWeapon(parseInt(e.key, 10));
        if (e.code === 'Space' && isGameRunning && player.y <= 0.05) player.vy = 10.5;
        if (e.code === 'ShiftLeft' && isGameRunning && player.dashCooldown <= 0) {
            player.dashTimer = 0.18; player.dashCooldown = 1.6;
        }
    });
    window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

    document.addEventListener('pointerlockchange', () => {
        isPointerLocked = document.pointerLockElement === arenaContainer;
        document.getElementById('pointer-hint').classList.toggle('hidden', !isGameRunning || isPointerLocked);
    });

    arenaContainer.addEventListener('click', () => {
        if (isGameRunning && !isPointerLocked) requestArenaPointerLock();
    });

    window.addEventListener('mousemove', e => {
        if (!isGameRunning || !isPointerLocked) return;
        const sens = player.isADS ? 0.0014 : 0.0024;
        player.yaw -= e.movementX * sens;
        player.pitch = Math.max(-0.45, Math.min(0.62, player.pitch + e.movementY * sens));
    });

    arenaContainer.addEventListener('mousedown', e => {
        if (!isGameRunning) return;
        if (e.button === 0) isMouseDown = true;
        if (e.button === 2) { player.isADS = true; document.getElementById('crosshair').classList.add('ads'); }
    });
    window.addEventListener('mouseup', e => {
        if (e.button === 0) isMouseDown = false;
        if (e.button === 2) { player.isADS = false; document.getElementById('crosshair').classList.remove('ads'); }
    });
    arenaContainer.addEventListener('contextmenu', e => e.preventDefault());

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
    document.querySelectorAll('.diff-pill').forEach(btn => btn.addEventListener('click', () => setDifficulty(btn.dataset.diff)));
    document.querySelectorAll('.tab-btn').forEach(btn => btn.addEventListener('click', () => switchProfileTab(btn.dataset.tab)));
    document.querySelectorAll('[data-buy]').forEach(btn => btn.addEventListener('click', () => buyItem(btn.dataset.buy)));
    document.getElementById('profile-tab-content').addEventListener('click', e => {
        const eq = e.target.closest('[data-equip]');
        if (eq) { equipWeapon(parseInt(eq.dataset.equip, 10)); switchProfileTab('weapons'); }
    });

    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        if (renderer) renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // --- GAMEPLAY ---
    function reloadWeapon() {
        player.isReloading = true; playSound('reload');
        setTimeout(() => {
            if (isGameRunning) { activeWeapon.ammo = activeWeapon.maxAmmo; player.isReloading = false; updateHUD(); }
        }, activeWeapon.reloadTime);
    }

    function resetGameVars() {
        clearArenaEntities();
        player.x = 0; player.y = 0; player.z = 0; player.vy = 0;
        player.hp = player.maxHp; player.isReloading = false; player.isADS = false;
        player.dashCooldown = 0; player.dashTimer = 0;
        score = 0; runKills = 0; shootCooldown = 0; enemySpawnTimer = 0.6; itemSpawnTimer = 10;
        activeWeapon = { ...weaponsData[currentWeaponKey] };
        syncWeaponVisuals(); updateHUD();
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

    function collidesObstacle(x, z, r = 0.9) {
        return obstacles.some(o => Math.abs(x - o.x) < o.hw + r && Math.abs(z - o.z) < o.hd + r);
    }

    function spawnEnemy3D() {
        const isBoss = Math.random() < 0.15;
        const angle = Math.random() * Math.PI * 2;
        const dist = 36 + Math.random() * 10;
        const mesh = createLowPolyOperator(true, isBoss);
        mesh.position.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
        scene.add(mesh);
        const mult = gameSettings.difficulty === 'hard' ? 1.35 : (gameSettings.difficulty === 'easy' ? 0.8 : 1.0);
        enemies.push({
            mesh, isBoss, hp: isBoss ? 6 : 2,
            speed: (isBoss ? 4.8 : 7.5) * mult,
            radius: isBoss ? 1.8 : 1.0,
            shootTimer: 1.4 + Math.random() * 1.4
        });
    }

    function spawnItem3D() {
        const type = Math.random() < 0.5 ? 'medkit' : 'ammo';
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(1.1, 1.1, 1.1),
            new THREE.MeshStandardMaterial({ color: type === 'medkit' ? 0x00ff87 : 0x00f0ff, emissive: type === 'medkit' ? 0x00ff87 : 0x00f0ff, emissiveIntensity: 0.35 })
        );
        mesh.position.set((Math.random() - 0.5) * 44, 0.7, (Math.random() - 0.5) * 44);
        scene.add(mesh);
        items.push({ mesh, type });
    }

    function spawnExplosion3D(pos, isBoss) {
        const count = isBoss ? 22 : 10;
        const color = isBoss ? 0x9d4edd : 0xff4500;
        for (let i = 0; i < count; i++) {
            const m = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), new THREE.MeshBasicMaterial({ color }));
            m.position.copy(pos); m.position.y += 1.4;
            scene.add(m);
            particles.push({
                mesh: m,
                vx: (Math.random() - 0.5) * 14, vy: Math.random() * 9 + 2, vz: (Math.random() - 0.5) * 14,
                life: 0.55
            });
        }
    }

    function firePlayerWeapon() {
        if (player.isReloading || shootCooldown > 0) return;
        if (activeWeapon.ammo <= 0) { reloadWeapon(); return; }
        activeWeapon.ammo--;
        shootCooldown = activeWeapon.fireRate * 0.045;
        stats.shots++;
        playSound(`shoot_${activeWeapon.name}`);

        const pellets = activeWeapon.name === 'Shotgun' ? activeWeapon.pellets : 1;
        const spread = player.isADS ? activeWeapon.spread * 0.35 : activeWeapon.spread;
        const dir = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)).normalize();

        for (let p = 0; p < pellets; p++) {
            const shotDir = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * spread);
            const mesh = new THREE.Mesh(
                new THREE.SphereGeometry(activeWeapon.name === 'Sniper' ? 0.22 : 0.15, 6, 6),
                new THREE.MeshBasicMaterial({ color: 0x00f0ff })
            );
            mesh.position.set(player.x, 1.75, player.z).addScaledVector(shotDir, 1.4);
            scene.add(mesh);
            bullets.push({ mesh, vel: shotDir.multiplyScalar(activeWeapon.speed), damage: activeWeapon.damage, pierce: !!activeWeapon.pierce && pellets === 1, life: 1.4 });
        }
    }

    function updateArena(dt) {
        if (!isGameRunning) return;
        if (shootCooldown > 0) shootCooldown -= dt;
        if (player.dashCooldown > 0) player.dashCooldown -= dt;
        if (player.dashTimer > 0) player.dashTimer -= dt;

        enemySpawnTimer -= dt;
        if (enemySpawnTimer <= 0) { spawnEnemy3D(); enemySpawnTimer = gameSettings.difficulty === 'hard' ? 1.3 : 2.1; }
        itemSpawnTimer -= dt;
        if (itemSpawnTimer <= 0) { spawnItem3D(); itemSpawnTimer = 12; }

        const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
        const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
        const move = new THREE.Vector3();
        if (keys['w']) move.add(forward);
        if (keys['s']) move.sub(forward);
        if (keys['d']) move.add(right);
        if (keys['a']) move.sub(right);
        const isMoving = move.lengthSq() > 0;
        if (isMoving) move.normalize();

        const spd = player.speed * (player.dashTimer > 0 ? 2.5 : 1) * (player.isADS ? 0.65 : 1);
        const nx = Math.max(-48, Math.min(48, player.x + move.x * spd * dt));
        const nz = Math.max(-48, Math.min(48, player.z + move.z * spd * dt));
        if (!collidesObstacle(nx, player.z)) player.x = nx;
        if (!collidesObstacle(player.x, nz)) player.z = nz;

        player.vy -= 26 * dt;
        player.y = Math.max(0, player.y + player.vy * dt);
        if (player.y === 0) player.vy = 0;

        playerMesh.position.set(player.x, player.y, player.z);
        playerMesh.rotation.y = player.yaw;

        if (isMoving) {
            walkPhase += dt * 11;
            playerMesh.userData.leftLeg.rotation.x = Math.sin(walkPhase) * 0.65;
            playerMesh.userData.rightLeg.rotation.x = -Math.sin(walkPhase) * 0.65;
        } else {
            playerMesh.userData.leftLeg.rotation.x = 0;
            playerMesh.userData.rightLeg.rotation.x = 0;
        }

        if (isMouseDown) firePlayerWeapon();

        const targetFov = player.isADS ? 40 : 65;
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 12);
        camera.updateProjectionMatrix();

        const camDist = player.isADS ? 3.2 : 6.4;
        const camSide = player.isADS ? 0.95 : 1.35;
        const camHeight = player.isADS ? 2.45 : 3.4 + Math.sin(player.pitch) * 2.2;
        const camPos = new THREE.Vector3(player.x, player.y, player.z)
            .addScaledVector(forward, -camDist)
            .addScaledVector(right, camSide);
        camPos.y += camHeight;
        camera.position.lerp(camPos, Math.min(1, dt * 16));
        const lookTarget = new THREE.Vector3(player.x, player.y + 1.9, player.z).addScaledVector(forward, 12);
        camera.lookAt(lookTarget);

        for (let i = bullets.length - 1; i >= 0; i--) {
            const b = bullets[i];
            b.mesh.position.addScaledVector(b.vel, dt);
            b.life -= dt;
            if (b.life <= 0 || collidesObstacle(b.mesh.position.x, b.mesh.position.z, 0.2)) {
                scene.remove(b.mesh); bullets.splice(i, 1); continue;
            }
            for (let j = enemies.length - 1; j >= 0; j--) {
                const en = enemies[j];
                if (b.mesh.position.distanceTo(new THREE.Vector3(en.mesh.position.x, 1.6, en.mesh.position.z)) < en.radius + 0.65) {
                    en.hp -= b.damage;
                    if (!b.pierce) { scene.remove(b.mesh); bullets.splice(i, 1); }
                    if (en.hp <= 0) {
                        spawnExplosion3D(en.mesh.position, en.isBoss);
                        scene.remove(en.mesh); enemies.splice(j, 1);
                        score += en.isBoss ? 300 : 100;
                        runKills++; stats.kills++; if (en.isBoss) stats.bosses++;
                        checkAchievements(score); playSound('hit');
                    }
                    break;
                }
            }
        }

        for (let i = enemies.length - 1; i >= 0; i--) {
            const en = enemies[i];
            const dx = player.x - en.mesh.position.x, dz = player.z - en.mesh.position.z;
            const dist = Math.hypot(dx, dz) || 1;
            const nx = en.mesh.position.x + (dx / dist) * en.speed * dt;
            const nz = en.mesh.position.z + (dz / dist) * en.speed * dt;
            if (!collidesObstacle(nx, nz, en.radius)) { en.mesh.position.x = nx; en.mesh.position.z = nz; }
            en.mesh.rotation.y = Math.atan2(dx, dz);

            if (gameSettings.difficulty !== 'easy') {
                en.shootTimer -= dt;
                if (en.shootTimer <= 0 && dist < 44) {
                    en.shootTimer = gameSettings.difficulty === 'hard' ? 1.4 : 2.3;
                    const ebMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff2a6d }));
                    ebMesh.position.set(en.mesh.position.x, 1.7, en.mesh.position.z);
                    scene.add(ebMesh);
                    enemyBullets.push({ mesh: ebMesh, vel: new THREE.Vector3(dx / dist, 0, dz / dist).multiplyScalar(22), life: 2.5 });
                }
            }
            if (dist < player.radius + en.radius) { player.hp -= (en.isBoss ? 22 : 10) * dt; checkGameOver(); }
        }

        for (let i = enemyBullets.length - 1; i >= 0; i--) {
            const eb = enemyBullets[i];
            eb.mesh.position.addScaledVector(eb.vel, dt);
            eb.life -= dt;
            if (eb.life <= 0 || collidesObstacle(eb.mesh.position.x, eb.mesh.position.z, 0.2)) { scene.remove(eb.mesh); enemyBullets.splice(i, 1); continue; }
            if (eb.mesh.position.distanceTo(new THREE.Vector3(player.x, player.y + 1.5, player.z)) < 1.25 && player.dashTimer <= 0) {
                player.hp -= gameSettings.difficulty === 'hard' ? 12 : 6;
                scene.remove(eb.mesh); enemyBullets.splice(i, 1); checkGameOver();
            }
        }

        for (let i = items.length - 1; i >= 0; i--) {
            const it = items[i]; it.mesh.rotation.y += dt * 2.2;
            if (it.mesh.position.distanceTo(new THREE.Vector3(player.x, 0.7, player.z)) < 2.1) {
                if (it.type === 'medkit') player.hp = Math.min(player.maxHp, player.hp + 30);
                else activeWeapon.ammo = activeWeapon.maxAmmo;
                scene.remove(it.mesh); items.splice(i, 1);
            }
        }
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i]; p.vy -= 20 * dt;
            p.mesh.position.x += p.vx * dt; p.mesh.position.y = Math.max(0.1, p.mesh.position.y + p.vy * dt); p.mesh.position.z += p.vz * dt;
            p.life -= dt; if (p.life <= 0) { scene.remove(p.mesh); particles.splice(i, 1); }
        }

        document.getElementById('score').textContent = score;
        document.getElementById('hud-kills').textContent = runKills;
        document.getElementById('hp').textContent = Math.max(0, Math.ceil(player.hp));
        document.getElementById('ammo').textContent = player.isReloading ? 'RELOAD' : activeWeapon.ammo;
    }

    function checkGameOver() {
        if (player.hp <= 0) {
            player.hp = 0; isGameRunning = false;
            if (document.pointerLockElement) document.exitPointerLock();
            if (score > highscore) { highscore = score; localStorage.setItem('survival_arena_highscore', highscore); }
            checkAchievements(score); saveGameData();
            document.getElementById('final-name').textContent = player.name;
            document.getElementById('final-score').textContent = score;
            document.getElementById('final-kills').textContent = runKills;
            document.getElementById('final-highscore').textContent = highscore;
            ['game-hud', 'game-instructions', 'weapon-slots', 'crosshair', 'pointer-hint', 'arena-container'].forEach(id => {
                document.getElementById(id).classList.add('hidden');
            });
            document.getElementById('game-over-screen').classList.remove('hidden');
        }
    }

    function restartGame() {
        document.getElementById('game-over-screen').classList.add('hidden');
        ['game-hud', 'game-instructions', 'weapon-slots', 'crosshair', 'arena-container'].forEach(id => {
            document.getElementById(id).classList.remove('hidden');
        });
        stats.matches++; saveGameData(); resetGameVars();
        isGameRunning = true; requestArenaPointerLock();
    }

    let lastTime = performance.now();
    function loop(now) {
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        if (!isDraggingPreview) lobbyOperator.rotation.y += dt * 0.65;
        if (previewRenderer) previewRenderer.render(previewScene, previewCamera);

        if (isGameRunning) {
            updateArena(dt);
            if (renderer) renderer.render(scene, camera);
        }
        requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
});
