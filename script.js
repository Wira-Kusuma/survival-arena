document.addEventListener('DOMContentLoaded', () => {
    if (!window.THREE) {
        alert('Three.js gagal dimuat. Periksa koneksi internet untuk CDN Three.js.');
        return;
    }

    // ==================== DOM & CONSTANTS ====================
    const arenaContainer = document.getElementById('arena-container');
    const charCanvas = document.getElementById('charCanvas');
    const SAVE_KEY = 'survival_arena_save';
    const HIGHSCORE_KEY = 'survival_arena_highscore';
    const OPERATOR_KEY = 'survival_arena_operator';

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

    const EMOTE_LIST = ['wave', 'salute', 'dance', 'flex'];
    const EMOTE_HOTKEYS = { F1: 'wave', F2: 'salute', F3: 'dance', F4: 'flex' };

    const WEAPON_TEMPLATES = {
        1: { name: 'Pistol', damage: 1, fireRate: 14, ammo: 15, maxAmmo: 15, reloadTime: 1000, speed: 46, spread: 0.01, unlocked: true },
        2: { name: 'SMG', damage: 0.65, fireRate: 5, ammo: 35, maxAmmo: 35, reloadTime: 1200, speed: 52, spread: 0.07, unlocked: false },
        3: { name: 'Shotgun', damage: 1.2, fireRate: 34, ammo: 8, maxAmmo: 8, reloadTime: 1800, speed: 42, spread: 0.22, pellets: 5, unlocked: false },
        4: { name: 'Sniper', damage: 4.5, fireRate: 48, ammo: 5, maxAmmo: 5, reloadTime: 2200, speed: 78, spread: 0.002, pierce: true, unlocked: false }
    };

    // ==================== STATE ====================
    const state = {
        weapons: structuredClone ? structuredClone(WEAPON_TEMPLATES) : JSON.parse(JSON.stringify(WEAPON_TEMPLATES)),
        currentWeaponKey: 1,
        player: {
            name: 'Operator',
            x: 0, y: 0, z: 0, vy: 0,
            radius: 0.9, speed: 12,
            hp: 100, maxHp: 100,
            yaw: 0, pitch: 0.14,
            speedLevel: 1, rateLevel: 1,
            isReloading: false, reloadTimer: 0,
            isADS: false,
            dashCooldown: 0, dashTimer: 0,
            emote: null, emoteTimer: 0
        },
        stats: { kills: 0, bosses: 0, matches: 0, shots: 0, unlocked: [] },
        settings: { difficulty: 'normal' },
        score: 0,
        highscore: 0,
        runKills: 0,
        isGameRunning: false,
        isPausedFromGame: false,
        hasBooted: false,
        shootCooldown: 0,
        enemySpawnTimer: 0,
        itemSpawnTimer: 0,
        walkPhase: 0,
        isMouseDown: false,
        isPointerLocked: false,
        keys: Object.create(null)
    };

    const getActiveWeapon = () => state.weapons[state.currentWeaponKey];

    // ==================== AUDIO ====================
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
        osc.connect(gain);
        gain.connect(ac.destination);
        const now = ac.currentTime;

        const presets = {
            shoot: { type: 'sawtooth', f0: 340, f1: 55, dur: 0.09, vol: 0.14 },
            reload: { type: 'sine', f0: 580, f1: 840, dur: 0.28, vol: 0.10 },
            hit: { type: 'square', f0: 160, f1: 45, dur: 0.08, vol: 0.18 },
            emote: { type: 'triangle', f0: 440, f1: 660, dur: 0.16, vol: 0.12 }
        };
        const p = presets[type.startsWith('shoot') ? 'shoot' : type];
        if (!p) return;

        osc.type = p.type;
        osc.frequency.setValueAtTime(p.f0, now);
        osc.frequency.exponentialRampToValueAtTime(p.f1, now + p.dur);
        gain.gain.setValueAtTime(p.vol, now);
        gain.gain.linearRampToValueAtTime(0.01, now + p.dur);
        osc.start(now);
        osc.stop(now + p.dur);
    }

    // ==================== STORAGE & PROGRESSION ====================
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
            { name: `${state.player.name} (YOU)`, score: state.highscore, kills: state.stats.kills, isBot: false }
        ].sort((a, b) => b.score - a.score);
    }

    function saveGameData() {
        const active = getActiveWeapon();
        localStorage.setItem(SAVE_KEY, JSON.stringify({
            name: state.player.name,
            maxHp: state.player.maxHp,
            speed: state.player.speed,
            speedLevel: state.player.speedLevel,
            rateLevel: state.player.rateLevel,
            equippedWeapon: state.currentWeaponKey,
            difficulty: state.settings.difficulty,
            weapons: {
                2: state.weapons[2].unlocked,
                3: state.weapons[3].unlocked,
                4: state.weapons[4].unlocked
            },
            maxAmmo: active.maxAmmo,
            stats: state.stats
        }));
    }

    function loadGameData() {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return false;
        try {
            const d = JSON.parse(raw);
            state.player.name = d.name || 'Operator';
            state.player.maxHp = d.maxHp || 100;
            state.player.speed = d.speed || 12;
            state.player.speedLevel = d.speedLevel || 1;
            state.player.rateLevel = d.rateLevel || 1;
            state.settings.difficulty = d.difficulty || 'normal';

            if (d.weapons) {
                [2, 3, 4].forEach(k => { state.weapons[k].unlocked = !!d.weapons[k]; });
            }
            if (d.maxAmmo) {
                Object.values(state.weapons).forEach(w => {
                    w.maxAmmo = d.maxAmmo;
                    w.ammo = d.maxAmmo;
                });
            }
            if (d.equippedWeapon && state.weapons[d.equippedWeapon]?.unlocked) {
                state.currentWeaponKey = d.equippedWeapon;
            }
            if (d.stats) state.stats = { ...state.stats, ...d.stats };
            return true;
        } catch (err) {
            console.error('Failed to parse save:', err);
            return false;
        }
    }

    function checkAchievements(currentRunScore = 0) {
        const unlockedCount = Object.values(state.weapons).filter(w => w.unlocked).length;
        const snapshot = {
            kills: state.stats.kills,
            bosses: state.stats.bosses,
            unlockedCount,
            bestRunScore: Math.max(state.highscore, currentRunScore)
        };
        let changed = false;
        ACHIEVEMENTS.forEach(a => {
            if (!state.stats.unlocked.includes(a.id) && a.check(snapshot)) {
                state.stats.unlocked.push(a.id);
                changed = true;
                showToast('ACHIEVEMENT UNLOCKED', `${a.title} — ${a.desc}`);
            }
        });
        if (changed) saveGameData();
    }

    // ==================== 3D CHARACTER RIG & EMOTES ====================
    function createLowPolyOperator(isEnemy = false, isBoss = false) {
        const group = new THREE.Group();
        const bodyColor = isEnemy ? (isBoss ? 0x9d4edd : 0xff4500) : 0x00ff87;
        const armorColor = isEnemy ? 0x2a1426 : 0x16293d;
        const visorColor = isEnemy ? 0xff2a6d : 0x00f0ff;

        const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.42, metalness: 0.25 });
        const armorMat = new THREE.MeshStandardMaterial({ color: armorColor, roughness: 0.58, metalness: 0.4 });
        const visorMat = new THREE.MeshStandardMaterial({ color: visorColor, emissive: visorColor, emissiveIntensity: 0.45 });

        const torso = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.35, 0.65), bodyMat);
        torso.position.y = 1.65;
        torso.castShadow = true;
        group.add(torso);

        const pack = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.9, 0.35), armorMat);
        pack.position.set(0, 1.72, -0.45);
        pack.castShadow = true;
        group.add(pack);

        const headGroup = new THREE.Group();
        headGroup.position.set(0, 2.38, 0);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.75), armorMat);
        head.position.y = 0.37;
        head.castShadow = true;
        headGroup.add(head);

        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.14), visorMat);
        visor.position.set(0, 0.40, 0.36);
        headGroup.add(visor);
        group.add(headGroup);

        const makeLimb = (x, y, w, h, d, mat) => {
            const pivot = new THREE.Group();
            pivot.position.set(x, y, 0);
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            mesh.position.y = -h / 2;
            mesh.castShadow = true;
            pivot.add(mesh);
            return pivot;
        };

        const leftArmPivot = makeLimb(-0.74, 2.18, 0.32, 0.95, 0.32, bodyMat);
        const rightArmPivot = makeLimb(0.74, 2.18, 0.32, 0.95, 0.32, bodyMat);
        group.add(leftArmPivot, rightArmPivot);

        const gunGroup = new THREE.Group();
        const receiver = new THREE.Mesh(
            new THREE.BoxGeometry(0.22, 0.28, 1.25),
            new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.3 })
        );
        receiver.position.set(0, 0, 0.45);
        gunGroup.add(receiver);
        gunGroup.position.set(0, -0.72, 0.18);
        gunGroup.userData = { receiver };
        rightArmPivot.add(gunGroup);
        rightArmPivot.rotation.x = -0.45;

        const leftLegPivot = makeLimb(-0.3, 1.0, 0.42, 1.0, 0.45, armorMat);
        const rightLegPivot = makeLimb(0.3, 1.0, 0.42, 1.0, 0.45, armorMat);
        group.add(leftLegPivot, rightLegPivot);

        const scale = isBoss ? 1.85 : 1.0;
        group.scale.setScalar(scale);
        group.userData = {
            torso, headGroup, leftArmPivot, rightArmPivot,
            leftLeg: leftLegPivot, rightLeg: rightLegPivot,
            gunGroup, receiver, baseScale: scale
        };
        return group;
    }

    function applyWeaponVisual(gunGroup, weaponKey) {
        const receiver = gunGroup?.userData?.receiver;
        if (!receiver) return;
        const lenMap = { 1: 0.9, 2: 1.25, 3: 1.45, 4: 1.95 };
        const colorMap = { 1: 0x94a3b8, 2: 0x00f0ff, 3: 0xffea00, 4: 0x00ff87 };
        receiver.scale.z = (lenMap[weaponKey] || 1) / 1.25;
        receiver.material.color.setHex(colorMap[weaponKey] || 0x94a3b8);
    }

    function resetPose(rig) {
        const u = rig.userData;
        u.torso.position.set(0, 1.65, 0);
        u.torso.rotation.set(0, 0, 0);
        u.headGroup.position.set(0, 2.38, 0);
        u.headGroup.rotation.set(0, 0, 0);
        u.leftArmPivot.rotation.set(0, 0, 0);
        u.rightArmPivot.rotation.set(-0.45, 0, 0);
        u.leftLeg.rotation.set(0, 0, 0);
        u.rightLeg.rotation.set(0, 0, 0);
    }

    function animateEmoteRig(rig, emoteName, t) {
        const u = rig.userData;
        resetPose(rig);
        if (emoteName === 'wave') {
            u.leftArmPivot.rotation.z = -2.65;
            u.leftArmPivot.rotation.x = Math.sin(t * 14) * 0.35;
            u.headGroup.rotation.z = Math.sin(t * 7) * 0.14;
        } else if (emoteName === 'salute') {
            u.leftArmPivot.rotation.z = -2.25;
            u.leftArmPivot.rotation.x = -0.55;
            u.headGroup.rotation.x = -0.1;
            u.torso.position.y = 1.68;
        } else if (emoteName === 'dance') {
            const bounce = Math.abs(Math.sin(t * 10)) * 0.22;
            u.torso.position.y = 1.65 + bounce;
            u.headGroup.position.y = 2.38 + bounce;
            u.torso.rotation.y = Math.sin(t * 5) * 0.35;
            u.leftArmPivot.rotation.z = -1.6 + Math.sin(t * 10) * 0.9;
            u.rightArmPivot.rotation.z = 1.6 - Math.sin(t * 10) * 0.9;
            u.rightArmPivot.rotation.x = 0;
            u.leftLeg.rotation.x = Math.sin(t * 10) * 0.55;
            u.rightLeg.rotation.x = -Math.sin(t * 10) * 0.55;
        } else if (emoteName === 'flex') {
            u.leftArmPivot.rotation.z = -1.95;
            u.leftArmPivot.rotation.y = 0.5;
            u.rightArmPivot.rotation.z = 1.95;
            u.rightArmPivot.rotation.x = 0;
            u.torso.position.y = 1.7 + Math.sin(t * 12) * 0.05;
        }
    }

    // ==================== LOBBY 3D PREVIEW ====================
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

    previewScene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const pDir = new THREE.DirectionalLight(0x00f0ff, 1.45);
    pDir.position.set(4, 7, 5);
    previewScene.add(pDir);

    const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(1.75, 1.95, 0.22, 24),
        new THREE.MeshStandardMaterial({ color: 0x111e2f, emissive: 0x00ff87, emissiveIntensity: 0.28 })
    );
    pedestal.position.y = -0.1;
    previewScene.add(pedestal);

    const lobbyOperator = createLowPolyOperator(false, false);
    previewScene.add(lobbyOperator);

    let lobbyEmote = null, lobbyEmoteTimer = 0, lobbyClock = 0;

    function triggerLobbyEmote(name) {
        lobbyEmote = name;
        lobbyEmoteTimer = 2.6;
        playSound('emote');
        document.querySelectorAll('#lobby-emote-bar .emote-pill').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.emote === name);
        });
    }

    let isDraggingPreview = false, dragMoved = false, prevX = 0;
    const charBox = document.getElementById('char-preview-box');
    charBox.addEventListener('mousedown', e => {
        if (e.target.closest('.emote-pill')) return;
        isDraggingPreview = true;
        dragMoved = false;
        prevX = e.clientX;
    });
    window.addEventListener('mousemove', e => {
        if (!isDraggingPreview) return;
        if (Math.abs(e.clientX - prevX) > 2) dragMoved = true;
        lobbyOperator.rotation.y += (e.clientX - prevX) * 0.015;
        prevX = e.clientX;
    });
    window.addEventListener('mouseup', () => {
        if (isDraggingPreview && !dragMoved) {
            triggerLobbyEmote(EMOTE_LIST[Math.floor(Math.random() * EMOTE_LIST.length)]);
        }
        isDraggingPreview = false;
    });

    // ==================== 3D URBAN ARENA ====================
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x091324);
    scene.fog = new THREE.FogExp2(0x091324, 0.0085);

    const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 300);
    let renderer = null;
    try {
        renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.shadowMap.enabled = true;
        arenaContainer.appendChild(renderer.domElement);
    } catch (e) {
        console.warn('Arena WebGLRenderer unavailable:', e);
    }

    scene.add(new THREE.AmbientLight(0xa5b4fc, 0.85));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
    dirLight.position.set(35, 55, 28);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(140, 140),
        new THREE.MeshStandardMaterial({ color: 0x0d1726, roughness: 0.88 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const roadMat = new THREE.MeshStandardMaterial({ color: 0x162236, roughness: 0.9 });
    const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(14, 130), roadMat);
    roadNS.rotation.x = -Math.PI / 2; roadNS.position.y = 0.015;
    const roadEW = new THREE.Mesh(new THREE.PlaneGeometry(130, 14), roadMat);
    roadEW.rotation.x = -Math.PI / 2; roadEW.position.y = 0.015;
    scene.add(roadNS, roadEW);

    const grid = new THREE.GridHelper(130, 52, 0x00ff87, 0x1b263b);
    grid.position.y = 0.025;
    scene.add(grid);

    function createBuildingTexture(accentHex) {
        const c = document.createElement('canvas');
        c.width = 128; c.height = 256;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#152238';
        ctx.fillRect(0, 0, 128, 256);
        ctx.fillStyle = '#0e1726';
        for (let y = 0; y < 256; y += 32) ctx.fillRect(0, y, 128, 4);
        for (let row = 0; row < 7; row++) {
            for (let col = 0; col < 3; col++) {
                ctx.fillStyle = (row + col) % 2 === 0 ? accentHex : '#1e3a5f';
                ctx.fillRect(14 + col * 38, 12 + row * 34, 24, 18);
            }
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        return tex;
    }

    const winCyanTex = createBuildingTexture('#38bdf8');
    const winGoldTex = createBuildingTexture('#facc15');
    const winMintTex = createBuildingTexture('#34d399');

    const obstacles = [];
    const walkableRoofs = [];

    function addBuilding({ x, z, w, h, d, tex, roofColor = 0x1e293b, climbable = false }) {
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(w, h, d),
            new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.2 })
        );
        mesh.position.set(x, h / 2, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);

        const roof = new THREE.Mesh(
            new THREE.BoxGeometry(w + 0.35, 0.35, d + 0.35),
            new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.5 })
        );
        roof.position.set(x, h + 0.15, z);
        scene.add(roof);

        obstacles.push({ x, z, hw: w / 2, hd: d / 2, h });
        if (climbable) walkableRoofs.push({ x, z, hw: w / 2, hd: d / 2, topY: h + 0.32 });
    }

    function addSteppedRamp(x, z, dirX, dirZ, steps, stepH, stepLen, width) {
        const stepMat = new THREE.MeshStandardMaterial({ color: 0x00b4d8, roughness: 0.5 });
        for (let i = 1; i <= steps; i++) {
            const h = i * stepH;
            const sx = x + dirX * (i * stepLen);
            const sz = z + dirZ * (i * stepLen);
            const bw = dirX !== 0 ? stepLen : width;
            const bd = dirZ !== 0 ? stepLen : width;
            const m = new THREE.Mesh(new THREE.BoxGeometry(bw, h, bd), stepMat);
            m.position.set(sx, h / 2, sz);
            m.castShadow = true; m.receiveShadow = true;
            scene.add(m);
            obstacles.push({ x: sx, z: sz, hw: bw / 2, hd: bd / 2, h });
            walkableRoofs.push({ x: sx, z: sz, hw: bw / 2, hd: bd / 2, topY: h });
        }
    }

    [
        { x: -22, z: -20, w: 12, h: 14, d: 12, tex: winCyanTex, roofColor: 0x0f172a, climbable: true },
        { x: 24, z: -22, w: 14, h: 18, d: 12, tex: winGoldTex, roofColor: 0x1e293b, climbable: true },
        { x: -25, z: 22, w: 13, h: 16, d: 13, tex: winMintTex, roofColor: 0x0f172a, climbable: true },
        { x: 23, z: 23, w: 12, h: 12, d: 12, tex: winCyanTex, roofColor: 0x1e293b, climbable: true },
        { x: -14, z: -4, w: 8, h: 4.2, d: 8, tex: winMintTex, roofColor: 0x00ff87, climbable: true },
        { x: 14, z: 5, w: 8, h: 4.2, d: 8, tex: winGoldTex, roofColor: 0x00f0ff, climbable: true },
        { x: 0, z: -15, w: 7, h: 2.3, d: 2.4, tex: winCyanTex, roofColor: 0x334155, climbable: true },
        { x: 0, z: 15, w: 7, h: 2.3, d: 2.4, tex: winCyanTex, roofColor: 0x334155, climbable: true }
    ].forEach(addBuilding);

    addSteppedRamp(-14, 0, 0, 1, 4, 1.05, 1.35, 3.2);
    addSteppedRamp(14, 1, 0, -1, 4, 1.05, 1.35, 3.2);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x111c2e, roughness: 0.8 });
    [
        [0, -64, 130, 7, 2], [0, 64, 130, 7, 2],
        [-64, 0, 2, 7, 130], [64, 0, 2, 7, 130]
    ].forEach(([wx, wz, ww, wh, wd]) => {
        const wMesh = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, wd), wallMat);
        wMesh.position.set(wx, wh / 2, wz);
        scene.add(wMesh);
    });

    [[-9, -9], [9, -9], [-9, 9], [9, 9]].forEach(([lx, lz]) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.5, 8), new THREE.MeshStandardMaterial({ color: 0x334155 }));
        pole.position.set(lx, 3.25, lz);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), new THREE.MeshBasicMaterial({ color: 0x00f0ff }));
        beacon.position.set(lx, 6.6, lz);
        scene.add(pole, beacon);
    });

    const playerMesh = createLowPolyOperator(false, false);
    scene.add(playerMesh);

    const entities = { bullets: [], enemyBullets: [], enemies: [], items: [], particles: [] };

    function syncWeaponVisuals() {
        applyWeaponVisual(lobbyOperator.userData.gunGroup, state.currentWeaponKey);
        applyWeaponVisual(playerMesh.userData.gunGroup, state.currentWeaponKey);
    }

    // ==================== UI & NAVIGATION ====================
    const HUD_IDS = ['game-hud', 'game-instructions', 'weapon-slots', 'crosshair', 'pointer-hint', 'emote-wheel', 'arena-container'];
    const setHudVisibility = (ids, visible) => ids.forEach(id => document.getElementById(id).classList.toggle('hidden', !visible));

    function requestArenaPointerLock() {
        try {
            const res = arenaContainer.requestPointerLock?.();
            if (res && typeof res.catch === 'function') res.catch(() => {});
        } catch (_) {}
    }

    function exitArenaPointerLock() {
        try {
            if (document.pointerLockElement) document.exitPointerLock();
        } catch (_) {}
    }

    function showScreen(screenId) {
        document.querySelectorAll('.screen, .modal-screen').forEach(s => s.classList.add('hidden'));
        document.getElementById(screenId).classList.remove('hidden');
        if (screenId === 'main-menu') {
            state.isGameRunning = false;
            exitArenaPointerLock();
            setHudVisibility(HUD_IDS, false);
            updateProfileUI();
        }
    }

    function closeModal(id) { document.getElementById(id).classList.add('hidden'); }

    function handlePressStart() {
        if (state.hasBooted) return;
        state.hasBooted = true;
        getAudioCtx();

        const hasSave = loadGameData();
        state.highscore = parseInt(localStorage.getItem(HIGHSCORE_KEY) || '0', 10) || 0;
        setDifficulty(state.settings.difficulty);
        syncWeaponVisuals();
        document.getElementById('press-start-screen').classList.add('hidden');

        const savedName = localStorage.getItem(OPERATOR_KEY);
        if (!hasSave && !savedName) {
            document.getElementById('onboarding-modal').classList.remove('hidden');
            document.getElementById('onboarding-name').focus();
        } else {
            if (savedName && !hasSave) state.player.name = savedName;
            updateProfileUI();
            showScreen('main-menu');
        }
    }

    function submitOnboardingName() {
        const val = document.getElementById('onboarding-name').value.trim();
        state.player.name = val || 'Operator';
        localStorage.setItem(OPERATOR_KEY, state.player.name);
        saveGameData();
        document.getElementById('onboarding-modal').classList.add('hidden');
        updateProfileUI();
        showScreen('main-menu');
    }

    function setDifficulty(diff) {
        state.settings.difficulty = diff;
        document.getElementById('difficulty-main').value = diff;
        document.querySelectorAll('.diff-pill').forEach(p => p.classList.toggle('active', p.dataset.diff === diff));
        document.getElementById('side-diff').textContent = diff.toUpperCase();
        saveGameData();
    }

    function updateProfileUI() {
        const { player, stats, highscore, currentWeaponKey, weapons } = state;
        document.getElementById('profile-name').textContent = player.name;
        document.getElementById('profile-initial').textContent = player.name.charAt(0).toUpperCase();
        document.getElementById('profile-rank').textContent = getRank(highscore);
        document.getElementById('menu-highscore').textContent = highscore;
        document.getElementById('lobby-weapon').textContent = weapons[currentWeaponKey].name;
        document.getElementById('side-matches').textContent = stats.matches;
        document.getElementById('side-kills').textContent = stats.kills;
        document.getElementById('side-bosses').textContent = stats.bosses;
        document.getElementById('side-ach').textContent = `${stats.unlocked.length}/${ACHIEVEMENTS.length}`;
        const pos = getLeaderboardEntries().findIndex(item => !item.isBot) + 1;
        document.getElementById('side-rank-pos').textContent = `#${pos}`;
    }

    function promptChangeName() {
        const next = prompt('Change Operator Name:', state.player.name);
        if (next && next.trim()) {
            state.player.name = next.trim();
            localStorage.setItem(OPERATOR_KEY, state.player.name);
            saveGameData();
            updateProfileUI();
        }
    }

    function switchProfileTab(tab) {
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === tab));
        const container = document.getElementById('profile-tab-content');
        const { player, stats, highscore, currentWeaponKey, weapons } = state;

        if (tab === 'overview') {
            container.innerHTML = `
                <div class="list-card"><div><b>Callsign &amp; Rank</b><span>${player.name} &bull; ${getRank(highscore)}</span></div><div class="badge-status">HS ${highscore}</div></div>
                <div class="list-card"><div><b>Total Eliminations</b><span>Matches: ${stats.matches} &bull; Shots: ${stats.shots}</span></div><div class="badge-status">${stats.kills} Kills</div></div>
                <div class="list-card"><div><b>Boss Takedowns</b><span>High-threat targets defeated</span></div><div class="badge-status">${stats.bosses} Bosses</div></div>
            `;
        } else if (tab === 'weapons') {
            container.innerHTML = Object.entries(weapons).map(([key, w]) => {
                const k = Number(key);
                const equipped = currentWeaponKey === k;
                const action = !w.unlocked
                    ? `<span class="badge-status" style="color:#94a3b8;border-color:#334155;">LOCKED</span>`
                    : equipped
                        ? `<span class="badge-status">EQUIPPED</span>`
                        : `<button class="store-btn" data-equip="${k}">EQUIP</button>`;
                return `<div class="list-card"><div><b>[${k}] ${w.name}</b><span>DMG ${w.damage} &bull; Rate ${w.fireRate} &bull; Mag ${w.maxAmmo}</span></div>${action}</div>`;
            }).join('');
        } else {
            container.innerHTML = ACHIEVEMENTS.map(a => {
                const unlocked = stats.unlocked.includes(a.id);
                return `<div class="list-card ${unlocked ? 'ach-unlocked' : ''}"><div style="color:#94a3b8"><b>${a.title}</b><span>${a.desc}</span></div><span class="badge-status" style="${unlocked ? '' : 'color:#94a3b8;border-color:#334155;'}">${unlocked ? 'UNLOCKED' : 'LOCKED'}</span></div>`;
            }).join('');
        }
    }

    function openProfileModal(tab = 'overview') {
        document.getElementById('profile-modal').classList.remove('hidden');
        switchProfileTab(tab);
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
        if (!state.weapons[key]?.unlocked) return;
        state.currentWeaponKey = key;
        state.player.isReloading = false;
        state.player.reloadTimer = 0;
        syncWeaponVisuals();
        saveGameData();
        updateProfileUI();
        updateHUD();
    }

    function resetSaveData() {
        if (!confirm('Hapus semua save data lokal?')) return;
        [SAVE_KEY, HIGHSCORE_KEY, OPERATOR_KEY].forEach(k => localStorage.removeItem(k));
        location.reload();
    }

    function clearArenaEntities() {
        Object.values(entities).forEach(arr => {
            arr.forEach(o => scene.remove(o.mesh || o));
            arr.length = 0;
        });
    }

    function startGame() {
        document.querySelectorAll('.screen, .modal-screen').forEach(s => s.classList.add('hidden'));
        setHudVisibility(['game-hud', 'game-instructions', 'weapon-slots', 'crosshair', 'arena-container'], true);
        document.getElementById('hud-name').textContent = state.player.name;
        state.stats.matches++;
        saveGameData();
        resetGameVars();
        state.isGameRunning = true;
        requestArenaPointerLock();
    }

    function triggerArenaEmote(name) {
        state.player.emote = name;
        state.player.emoteTimer = 2.6;
        document.getElementById('emote-wheel').classList.add('hidden');
        playSound('emote');
        if (state.isGameRunning && !state.isPointerLocked) requestArenaPointerLock();
    }

    function openStore(inGame) {
        state.isPausedFromGame = inGame;
        if (inGame) {
            state.isGameRunning = false;
            document.getElementById('emote-wheel').classList.add('hidden');
            exitArenaPointerLock();
        }
        updateStoreUI();
        document.getElementById('store-modal').classList.remove('hidden');
    }

    function closeStore() {
        document.getElementById('store-modal').classList.add('hidden');
        if (state.isPausedFromGame) {
            setHudVisibility(['game-hud', 'game-instructions', 'weapon-slots', 'crosshair', 'arena-container'], true);
            state.isGameRunning = true;
            requestArenaPointerLock();
        } else {
            showScreen('main-menu');
        }
    }

    function updateStoreUI() {
        const active = getActiveWeapon();
        [2, 3, 4].forEach(k => {
            const keyName = { 2: 'smg', 3: 'shotgun', 4: 'sniper' }[k];
            const w = state.weapons[k];
            const btn = document.getElementById(`btn-store-${keyName}`);
            btn.textContent = w.unlocked ? 'BOUGHT' : 'UNLOCK';
            btn.disabled = w.unlocked;
            document.getElementById(`desc-${keyName}`).textContent =
                `Status: ${w.unlocked ? 'Unlocked' : 'Locked'} | Rate: ${w.fireRate} | Dmg: ${w.damage}`;
        });
        document.getElementById('desc-rate').textContent = `Active Weapon Fire Rate Level ${state.player.rateLevel}`;
        document.getElementById('desc-hp').textContent = `Current Max HP: ${state.player.maxHp} HP (+30 HP)`;
        document.getElementById('desc-speed').textContent = `Movement Speed Level ${state.player.speedLevel}/4 (+2 Speed)`;
        document.getElementById('btn-store-speed').disabled = state.player.speedLevel >= 4;
        document.getElementById('desc-ammo').textContent = `Current Max Ammo: ${active.maxAmmo} (+10 Ammo)`;
    }

    function buyItem(type) {
        const { weapons, player } = state;
        if (type === 'smg') weapons[2].unlocked = true;
        if (type === 'shotgun') weapons[3].unlocked = true;
        if (type === 'sniper') weapons[4].unlocked = true;
        if (type === 'rate') {
            player.rateLevel++;
            Object.values(weapons).forEach(w => { w.fireRate = Math.max(2, w.fireRate - 2); });
        }
        if (type === 'hp') { player.maxHp += 30; player.hp = player.maxHp; }
        if (type === 'speed' && player.speedLevel < 4) { player.speed += 2; player.speedLevel++; }
        if (type === 'ammo') {
            Object.values(weapons).forEach(w => { w.maxAmmo += 10; w.ammo = w.maxAmmo; });
        }
        syncWeaponVisuals();
        checkAchievements(state.score);
        saveGameData();
        updateStoreUI();
        updateHUD();
    }

    // ==================== GAMEPLAY HELPERS ====================
    function reloadWeapon() {
        const active = getActiveWeapon();
        if (state.player.isReloading || active.ammo >= active.maxAmmo) return;
        state.player.isReloading = true;
        state.player.reloadTimer = active.reloadTime / 1000;
        playSound('reload');
        updateHUD();
    }

    function resetGameVars() {
        clearArenaEntities();
        Object.assign(state.player, {
            x: 0, y: 0, z: 0, vy: 0,
            hp: state.player.maxHp,
            isReloading: false, reloadTimer: 0, isADS: false,
            dashCooldown: 0, dashTimer: 0,
            emote: null, emoteTimer: 0
        });
        Object.values(state.weapons).forEach(w => { w.ammo = w.maxAmmo; });
        state.score = 0;
        state.runKills = 0;
        state.shootCooldown = 0;
        state.enemySpawnTimer = 0.6;
        state.itemSpawnTimer = 10;
        syncWeaponVisuals();
        updateHUD();
    }

    function updateHUD() {
        const active = getActiveWeapon();
        document.getElementById('hud-weapon').textContent = active.name;
        document.getElementById('max-ammo').textContent = active.maxAmmo;
        document.getElementById('hud-kills').textContent = state.runKills;
        document.getElementById('weapon-slots').innerHTML = [1, 2, 3, 4].map(k => {
            const w = state.weapons[k];
            return `<div class="slot-chip ${state.currentWeaponKey === k ? 'active' : ''} ${!w.unlocked ? 'locked' : ''}">[${k}] ${w.name}</div>`;
        }).join('');
    }

    function getSupportHeight(x, z, currentY) {
        let highest = 0;
        for (const r of walkableRoofs) {
            if (Math.abs(x - r.x) < r.hw + 0.45 && Math.abs(z - r.z) < r.hd + 0.45) {
                if (currentY + 0.55 >= r.topY && r.topY > highest) highest = r.topY;
            }
        }
        return highest;
    }

    function collidesObstacle(x, z, r = 0.9, feetY = 0) {
        return obstacles.some(o => feetY < o.h - 0.35 && Math.abs(x - o.x) < o.hw + r && Math.abs(z - o.z) < o.hd + r);
    }

    function spawnEnemy3D() {
        const isBoss = Math.random() < 0.15;
        const angle = Math.random() * Math.PI * 2;
        const dist = 42 + Math.random() * 14;
        const sx = Math.max(-56, Math.min(56, Math.cos(angle) * dist));
        const sz = Math.max(-56, Math.min(56, Math.sin(angle) * dist));
        const mesh = createLowPolyOperator(true, isBoss);
        mesh.position.set(sx, 0, sz);
        scene.add(mesh);
        const mult = state.settings.difficulty === 'hard' ? 1.35 : (state.settings.difficulty === 'easy' ? 0.8 : 1.0);
        entities.enemies.push({
            mesh, isBoss, hp: isBoss ? 6 : 2,
            speed: (isBoss ? 4.8 : 7.5) * mult,
            radius: isBoss ? 1.8 : 1.0,
            shootTimer: 1.4 + Math.random() * 1.4,
            phase: Math.random() * 6
        });
    }

    function spawnItem3D() {
        const type = Math.random() < 0.5 ? 'medkit' : 'ammo';
        const color = type === 'medkit' ? 0x00ff87 : 0x00f0ff;
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(1.1, 1.1, 1.1),
            new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35 })
        );
        let ix = 0, iz = 0;
        for (let tries = 0; tries < 10; tries++) {
            ix = (Math.random() - 0.5) * 64;
            iz = (Math.random() - 0.5) * 64;
            if (!collidesObstacle(ix, iz, 1.2, 0)) break;
        }
        mesh.position.set(ix, 0.7, iz);
        scene.add(mesh);
        entities.items.push({ mesh, type });
    }

    function spawnExplosion3D(pos, isBoss) {
        const count = isBoss ? 22 : 10;
        const color = isBoss ? 0x9d4edd : 0xff4500;
        for (let i = 0; i < count; i++) {
            const m = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), new THREE.MeshBasicMaterial({ color }));
            m.position.copy(pos);
            m.position.y += 1.4;
            scene.add(m);
            entities.particles.push({
                mesh: m,
                vx: (Math.random() - 0.5) * 14,
                vy: Math.random() * 9 + 2,
                vz: (Math.random() - 0.5) * 14,
                life: 0.55
            });
        }
    }

    function firePlayerWeapon() {
        const { player } = state;
        const active = getActiveWeapon();
        if (player.isReloading || state.shootCooldown > 0) return;
        if (active.ammo <= 0) { reloadWeapon(); return; }

        player.emote = null;
        active.ammo--;
        state.shootCooldown = active.fireRate * 0.045;
        state.stats.shots++;
        playSound(`shoot_${active.name}`);

        const pellets = active.name === 'Shotgun' ? active.pellets : 1;
        const spread = player.isADS ? active.spread * 0.35 : active.spread;
        const dir = new THREE.Vector3(-Math.sin(player.yaw), -Math.sin(player.pitch) * 0.35, -Math.cos(player.yaw)).normalize();

        for (let p = 0; p < pellets; p++) {
            const shotDir = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * spread);
            const mesh = new THREE.Mesh(
                new THREE.SphereGeometry(active.name === 'Sniper' ? 0.22 : 0.15, 6, 6),
                new THREE.MeshBasicMaterial({ color: 0x00f0ff })
            );
            mesh.position.set(player.x, player.y + 1.75, player.z).addScaledVector(shotDir, 1.4);
            scene.add(mesh);
            entities.bullets.push({
                mesh,
                vel: shotDir.multiplyScalar(active.speed),
                damage: active.damage,
                pierce: !!active.pierce && pellets === 1,
                life: 1.5
            });
        }
    }

    function checkGameOver() {
        const { player, score } = state;
        if (player.hp > 0) return;
        player.hp = 0;
        state.isGameRunning = false;
        exitArenaPointerLock();

        if (score > state.highscore) {
            state.highscore = score;
            localStorage.setItem(HIGHSCORE_KEY, String(score));
        }
        checkAchievements(score);
        saveGameData();

        document.getElementById('final-name').textContent = player.name;
        document.getElementById('final-score').textContent = score;
        document.getElementById('final-kills').textContent = state.runKills;
        document.getElementById('final-highscore').textContent = state.highscore;
        setHudVisibility(HUD_IDS, false);
        document.getElementById('game-over-screen').classList.remove('hidden');
    }

    function restartGame() {
        document.getElementById('game-over-screen').classList.add('hidden');
        setHudVisibility(['game-hud', 'game-instructions', 'weapon-slots', 'crosshair', 'arena-container'], true);
        state.stats.matches++;
        saveGameData();
        resetGameVars();
        state.isGameRunning = true;
        requestArenaPointerLock();
    }

    // ==================== UPDATE LOOP ====================
    function updateArena(dt) {
        if (!state.isGameRunning) return;
        const { player, settings, keys } = state;
        const active = getActiveWeapon();

        if (state.shootCooldown > 0) state.shootCooldown -= dt;
        if (player.dashCooldown > 0) player.dashCooldown -= dt;
        if (player.dashTimer > 0) player.dashTimer -= dt;

        if (player.isReloading) {
            player.reloadTimer -= dt;
            if (player.reloadTimer <= 0) {
                active.ammo = active.maxAmmo;
                player.isReloading = false;
                updateHUD();
            }
        }

        state.enemySpawnTimer -= dt;
        if (state.enemySpawnTimer <= 0) {
            spawnEnemy3D();
            state.enemySpawnTimer = settings.difficulty === 'hard' ? 1.3 : 2.1;
        }
        state.itemSpawnTimer -= dt;
        if (state.itemSpawnTimer <= 0) {
            spawnItem3D();
            state.itemSpawnTimer = 12;
        }

        const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
        const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
        const move = new THREE.Vector3();
        if (keys['w']) move.add(forward);
        if (keys['s']) move.sub(forward);
        if (keys['d']) move.add(right);
        if (keys['a']) move.sub(right);

        const isMoving = move.lengthSq() > 0;
        if (isMoving) {
            move.normalize();
            player.emote = null;
        }

        const spd = player.speed * (player.dashTimer > 0 ? 2.5 : 1) * (player.isADS ? 0.65 : 1);
        const nx = Math.max(-60, Math.min(60, player.x + move.x * spd * dt));
        const nz = Math.max(-60, Math.min(60, player.z + move.z * spd * dt));
        if (!collidesObstacle(nx, player.z, 0.85, player.y)) player.x = nx;
        if (!collidesObstacle(player.x, nz, 0.85, player.y)) player.z = nz;

        const floorY = getSupportHeight(player.x, player.z, player.y);
        player.vy -= 26 * dt;
        player.y += player.vy * dt;
        if (player.y <= floorY) { player.y = floorY; player.vy = 0; }

        playerMesh.position.set(player.x, player.y, player.z);
        playerMesh.rotation.y = player.yaw;

        if (player.emote && player.emoteTimer > 0) {
            player.emoteTimer -= dt;
            animateEmoteRig(playerMesh, player.emote, 2.6 - player.emoteTimer);
            if (player.emoteTimer <= 0) player.emote = null;
        } else if (isMoving) {
            resetPose(playerMesh);
            state.walkPhase += dt * 11;
            playerMesh.userData.leftLeg.rotation.x = Math.sin(state.walkPhase) * 0.65;
            playerMesh.userData.rightLeg.rotation.x = -Math.sin(state.walkPhase) * 0.65;
            playerMesh.userData.leftArmPivot.rotation.x = -Math.sin(state.walkPhase) * 0.45;
        } else {
            resetPose(playerMesh);
        }

        if (state.isMouseDown) firePlayerWeapon();

        camera.fov += ((player.isADS ? 40 : 65) - camera.fov) * Math.min(1, dt * 12);
        camera.updateProjectionMatrix();

        const isEmoting = !!player.emote;
        const camDist = isEmoting ? 5.2 : (player.isADS ? 3.2 : 6.4);
        const camSide = isEmoting ? 0 : (player.isADS ? 0.95 : 1.35);
        const camHeight = isEmoting ? 2.6 : (player.isADS ? 2.45 : 3.4 + Math.sin(player.pitch) * 2.2);
        const camPos = new THREE.Vector3(player.x, player.y, player.z)
            .addScaledVector(forward, isEmoting ? 4.2 : -camDist)
            .addScaledVector(right, camSide);
        camPos.y += camHeight;
        camera.position.lerp(camPos, Math.min(1, dt * 16));
        camera.lookAt(
            isEmoting
                ? new THREE.Vector3(player.x, player.y + 1.8, player.z)
                : new THREE.Vector3(player.x, player.y + 1.9, player.z).addScaledVector(forward, 12)
        );

        // Bullets
        for (let i = entities.bullets.length - 1; i >= 0; i--) {
            const b = entities.bullets[i];
            b.mesh.position.addScaledVector(b.vel, dt);
            b.life -= dt;
            if (b.life <= 0 || collidesObstacle(b.mesh.position.x, b.mesh.position.z, 0.2, b.mesh.position.y)) {
                scene.remove(b.mesh); entities.bullets.splice(i, 1); continue;
            }
            for (let j = entities.enemies.length - 1; j >= 0; j--) {
                const en = entities.enemies[j];
                const center = new THREE.Vector3(en.mesh.position.x, en.mesh.position.y + 1.6, en.mesh.position.z);
                if (b.mesh.position.distanceTo(center) < en.radius + 0.65) {
                    en.hp -= b.damage;
                    if (!b.pierce) { scene.remove(b.mesh); entities.bullets.splice(i, 1); }
                    if (en.hp <= 0) {
                        spawnExplosion3D(en.mesh.position, en.isBoss);
                        scene.remove(en.mesh); entities.enemies.splice(j, 1);
                        state.score += en.isBoss ? 300 : 100;
                        state.runKills++;
                        state.stats.kills++;
                        if (en.isBoss) state.stats.bosses++;
                        checkAchievements(state.score);
                        playSound('hit');
                    }
                    break;
                }
            }
        }

        // Enemies
        for (let i = entities.enemies.length - 1; i >= 0; i--) {
            const en = entities.enemies[i];
            en.phase += dt * 9;
            en.mesh.userData.leftLeg.rotation.x = Math.sin(en.phase) * 0.55;
            en.mesh.userData.rightLeg.rotation.x = -Math.sin(en.phase) * 0.55;

            const dx = player.x - en.mesh.position.x;
            const dz = player.z - en.mesh.position.z;
            const dist = Math.hypot(dx, dz) || 1;
            const nx = en.mesh.position.x + (dx / dist) * en.speed * dt;
            const nz = en.mesh.position.z + (dz / dist) * en.speed * dt;
            if (!collidesObstacle(nx, en.mesh.position.z, en.radius, 0)) en.mesh.position.x = nx;
            if (!collidesObstacle(en.mesh.position.x, nz, en.radius, 0)) en.mesh.position.z = nz;
            en.mesh.rotation.y = Math.atan2(dx, dz);

            if (settings.difficulty !== 'easy') {
                en.shootTimer -= dt;
                if (en.shootTimer <= 0 && dist < 48) {
                    en.shootTimer = settings.difficulty === 'hard' ? 1.4 : 2.3;
                    const ebMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff2a6d }));
                    ebMesh.position.set(en.mesh.position.x, 1.7, en.mesh.position.z);
                    scene.add(ebMesh);
                    const aimVec = new THREE.Vector3(dx, (player.y + 1.4) - 1.7, dz).normalize().multiplyScalar(22);
                    entities.enemyBullets.push({ mesh: ebMesh, vel: aimVec, life: 2.5 });
                }
            }
            if (dist < player.radius + en.radius && Math.abs(player.y - en.mesh.position.y) < 2.2) {
                player.hp -= (en.isBoss ? 22 : 10) * dt;
                checkGameOver();
            }
        }

        // Enemy bullets
        for (let i = entities.enemyBullets.length - 1; i >= 0; i--) {
            const eb = entities.enemyBullets[i];
            eb.mesh.position.addScaledVector(eb.vel, dt);
            eb.life -= dt;
            if (eb.life <= 0 || collidesObstacle(eb.mesh.position.x, eb.mesh.position.z, 0.2, eb.mesh.position.y)) {
                scene.remove(eb.mesh); entities.enemyBullets.splice(i, 1); continue;
            }
            if (eb.mesh.position.distanceTo(new THREE.Vector3(player.x, player.y + 1.5, player.z)) < 1.25 && player.dashTimer <= 0) {
                player.hp -= settings.difficulty === 'hard' ? 12 : 6;
                scene.remove(eb.mesh); entities.enemyBullets.splice(i, 1);
                checkGameOver();
            }
        }

        // Items & particles
        for (let i = entities.items.length - 1; i >= 0; i--) {
            const it = entities.items[i];
            it.mesh.rotation.y += dt * 2.2;
            if (it.mesh.position.distanceTo(new THREE.Vector3(player.x, player.y + 0.7, player.z)) < 2.2) {
                if (it.type === 'medkit') player.hp = Math.min(player.maxHp, player.hp + 30);
                else active.ammo = active.maxAmmo;
                scene.remove(it.mesh); entities.items.splice(i, 1);
            }
        }
        for (let i = entities.particles.length - 1; i >= 0; i--) {
            const p = entities.particles[i];
            p.vy -= 20 * dt;
            p.mesh.position.x += p.vx * dt;
            p.mesh.position.y = Math.max(0.1, p.mesh.position.y + p.vy * dt);
            p.mesh.position.z += p.vz * dt;
            p.life -= dt;
            if (p.life <= 0) { scene.remove(p.mesh); entities.particles.splice(i, 1); }
        }

        document.getElementById('score').textContent = state.score;
        document.getElementById('hud-kills').textContent = state.runKills;
        document.getElementById('hp').textContent = Math.max(0, Math.ceil(player.hp));
        document.getElementById('ammo').textContent = player.isReloading ? 'RELOAD' : active.ammo;
    }

    // ==================== EVENT BINDINGS ====================
    const pressScreen = document.getElementById('press-start-screen');
    pressScreen.addEventListener('click', handlePressStart);
    pressScreen.addEventListener('touchstart', handlePressStart, { passive: true });

    window.addEventListener('keydown', e => {
        if (!state.hasBooted) { handlePressStart(); return; }
        const k = e.key.toLowerCase();
        state.keys[k] = true;

        if (e.key === 'Enter' && !document.getElementById('onboarding-modal').classList.contains('hidden')) submitOnboardingName();
        if (k === 'r' && state.isGameRunning) reloadWeapon();
        if (k === 'b' && (state.isGameRunning || !document.getElementById('store-modal').classList.contains('hidden'))) {
            state.isGameRunning ? openStore(true) : closeStore();
        }
        if (k === 't' && state.isGameRunning) {
            const wheel = document.getElementById('emote-wheel');
            const opening = wheel.classList.contains('hidden');
            wheel.classList.toggle('hidden', !opening);
            if (opening) exitArenaPointerLock();
            else requestArenaPointerLock();
        }
        if (state.isGameRunning && EMOTE_HOTKEYS[e.key]) {
            e.preventDefault();
            triggerArenaEmote(EMOTE_HOTKEYS[e.key]);
        }
        if (['1', '2', '3', '4'].includes(e.key) && state.isGameRunning && !state.player.isReloading) {
            equipWeapon(Number(e.key));
        }
        if (e.code === 'Space' && state.isGameRunning) {
            const floorY = getSupportHeight(state.player.x, state.player.z, state.player.y);
            if (state.player.y <= floorY + 0.08) state.player.vy = 11.2;
        }
        if (e.code === 'ShiftLeft' && state.isGameRunning && state.player.dashCooldown <= 0) {
            state.player.dashTimer = 0.18;
            state.player.dashCooldown = 1.6;
        }
    });
    window.addEventListener('keyup', e => { state.keys[e.key.toLowerCase()] = false; });

    document.addEventListener('pointerlockchange', () => {
        state.isPointerLocked = document.pointerLockElement === arenaContainer;
        const wheelOpen = !document.getElementById('emote-wheel').classList.contains('hidden');
        document.getElementById('pointer-hint').classList.toggle('hidden', !state.isGameRunning || state.isPointerLocked || wheelOpen);
    });

    arenaContainer.addEventListener('click', () => {
        if (state.isGameRunning && !state.isPointerLocked && document.getElementById('emote-wheel').classList.contains('hidden')) {
            requestArenaPointerLock();
        }
    });

    window.addEventListener('mousemove', e => {
        if (!state.isGameRunning || !state.isPointerLocked) return;
        const sens = state.player.isADS ? 0.0014 : 0.0024;
        state.player.yaw -= e.movementX * sens;
        state.player.pitch = Math.max(-0.45, Math.min(0.62, state.player.pitch + e.movementY * sens));
    });

    arenaContainer.addEventListener('mousedown', e => {
        if (!state.isGameRunning) return;
        if (e.button === 0) state.isMouseDown = true;
        if (e.button === 2) { state.player.isADS = true; document.getElementById('crosshair').classList.add('ads'); }
    });
    window.addEventListener('mouseup', e => {
        if (e.button === 0) state.isMouseDown = false;
        if (e.button === 2) { state.player.isADS = false; document.getElementById('crosshair').classList.remove('ads'); }
    });
    arenaContainer.addEventListener('contextmenu', e => e.preventDefault());

    document.querySelectorAll('#lobby-emote-bar .emote-pill').forEach(btn => {
        btn.addEventListener('click', e => { e.stopPropagation(); triggerLobbyEmote(btn.dataset.emote); });
    });
    document.querySelectorAll('#emote-wheel .emote-chip').forEach(btn => {
        btn.addEventListener('click', () => triggerArenaEmote(btn.dataset.emote));
    });

    const clickBindings = {
        'onboarding-submit-btn': submitOnboardingName,
        'top-profile-btn': () => openProfileModal('overview'),
        'top-edit-name-btn': promptChangeName,
        'menu-profile-btn': () => openProfileModal('weapons'),
        'menu-leaderboard-btn': openLeaderboardModal,
        'start-btn': startGame,
        'main-store-btn': () => openStore(false),
        'settings-btn': () => document.getElementById('settings-modal').classList.remove('hidden'),
        'about-btn': () => document.getElementById('about-modal').classList.remove('hidden'),
        'open-store-btn': () => openStore(true),
        'hud-menu-btn': () => showScreen('main-menu'),
        'restart-btn': restartGame,
        'gameover-menu-btn': () => showScreen('main-menu'),
        'close-profile-btn': () => closeModal('profile-modal'),
        'close-leaderboard-btn': () => closeModal('leaderboard-modal'),
        'close-settings-btn': () => closeModal('settings-modal'),
        'close-store-btn': closeStore,
        'close-about-btn': () => closeModal('about-modal'),
        'reset-save-btn': resetSaveData
    };
    Object.entries(clickBindings).forEach(([id, fn]) => document.getElementById(id).addEventListener('click', fn));

    document.getElementById('difficulty-main').addEventListener('change', e => setDifficulty(e.target.value));
    document.querySelectorAll('.diff-pill').forEach(btn => btn.addEventListener('click', () => setDifficulty(btn.dataset.diff)));
    document.querySelectorAll('.tab-btn').forEach(btn => btn.addEventListener('click', () => switchProfileTab(btn.dataset.tab)));
    document.querySelectorAll('[data-buy]').forEach(btn => btn.addEventListener('click', () => buyItem(btn.dataset.buy)));
    document.getElementById('profile-tab-content').addEventListener('click', e => {
        const eq = e.target.closest('[data-equip]');
        if (eq) { equipWeapon(Number(eq.dataset.equip)); switchProfileTab('weapons'); }
    });

    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        if (renderer) renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // ==================== MAIN RAF LOOP ====================
    let lastTime = performance.now();
    function loop(now) {
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        lobbyClock += dt;

        if (!isDraggingPreview) lobbyOperator.rotation.y += dt * 0.55;
        if (lobbyEmote && lobbyEmoteTimer > 0) {
            lobbyEmoteTimer -= dt;
            animateEmoteRig(lobbyOperator, lobbyEmote, 2.6 - lobbyEmoteTimer);
            if (lobbyEmoteTimer <= 0) {
                lobbyEmote = null;
                document.querySelectorAll('#lobby-emote-bar .emote-pill').forEach(b => b.classList.remove('active'));
            }
        } else {
            resetPose(lobbyOperator);
            const bob = Math.sin(lobbyClock * 2.5) * 0.03;
            lobbyOperator.userData.torso.position.y = 1.65 + bob;
            lobbyOperator.userData.headGroup.position.y = 2.38 + bob;
        }
        if (previewRenderer) previewRenderer.render(previewScene, previewCamera);

        if (state.isGameRunning) {
            updateArena(dt);
            if (renderer) renderer.render(scene, camera);
        }
        requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
});
