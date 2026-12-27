import {fighters} from "./characters.js";
import {Game} from "./game.js";
import {Multiplayer} from "./multiplayer.js";

const $=selector=>document.querySelector(selector);
const screens=["home","select","battle","online","settings","help","news"];
const modeNames={duel:"1V1 ARCADE",teams:"3V3 SURVIVAL",training:"TRAINING"};
const modeTitles={duel:"選擇 1v1 對戰角色",teams:"組成你的三人隊伍",training:"挑選訓練角色"};

export class GameUI {
  constructor(controls) {
    this.controls=controls;this.mode="duel";this.selected=[];this.pickSide=0;this.difficulty="normal";this.homeMode="duel";this.homePicks=["milk","strawberry"];this.game=null;this.online=null;this.onlineSelection=[];
    try {this.touchControlsVisible=localStorage.getItem("milk-brawl-touch-visible")!=="false";}catch {this.touchControlsVisible=true;}
    try {this.touchControlsLocked=localStorage.getItem("milk-brawl-touch-locked")!=="false";}catch {this.touchControlsLocked=true;}
    this.toastTimer=0;this.orientationPaused=false;this.bind();this.renderHome();this.renderKeySettings();this.renderTouch();
    this.controls.onPause=()=>{if(this.game&&!this.game.finished&&$("#battle-screen").classList.contains("hidden")===false)this.togglePause();};
    this.controls.onChange=message=>{this.renderKeySettings();if(message)this.toast(message);};
    this.setTouchSettings();
    document.addEventListener("fullscreenchange",()=>this.updateFullscreenButton());
    window.addEventListener("resize",()=>this.updateOrientationNotice());
    window.addEventListener("orientationchange",()=>this.updateOrientationNotice());
    window.screen?.orientation?.addEventListener?.("change",()=>this.updateOrientationNotice());
  }
  bind() {
    document.addEventListener("click",e=>{
      const homeMode=e.target.closest("[data-home-mode]");if(homeMode){this.homeMode=homeMode.dataset.homeMode;this.renderHome();return;}
      const homePick=e.target.closest("[data-home-pick]");if(homePick){this.homePicks[Number(homePick.dataset.homeSide)]=homePick.dataset.homePick;this.renderHome();return;}
      const homeDifficulty=e.target.closest("[data-home-difficulty]");if(homeDifficulty){this.difficulty=homeDifficulty.dataset.homeDifficulty;this.renderHome();return;}
      const mode=e.target.closest("[data-mode]");if(mode){this.openSelect(mode.dataset.mode);return;}
      const screen=e.target.closest("[data-screen]");if(screen){this.show(screen.dataset.screen);if(screen.dataset.screen==="settings")this.renderKeySettings();return;}
      const home=e.target.closest("[data-home]");if(home){e.preventDefault();this.home();return;}
      const action=e.target.closest("[data-action]")?.dataset.action;if(action){this.action(action);return;}
      const training=e.target.closest("[data-training]")?.dataset.training;if(training){this.game?.resetTraining(training);return;}
      const online=e.target.closest("[data-online]")?.dataset.online;if(online){this.onlineAction(online);return;}
      const bind=e.target.closest("[data-bind]");if(bind){this.controls.beginCapture(bind.dataset.bind,bind);return;}
      const fighter=e.target.closest("[data-fighter]");if(fighter){this.selectFighter(fighter.dataset.fighter);return;}
      const pick=e.target.closest("[data-pick-side]");if(pick){this.pickSide=Number(pick.dataset.pickSide);this.renderSelect();return;}
      if(e.target.closest("[data-room-ready]")){this.online?.ready(!this.localReady);return;}
      if(e.target.closest("[data-room-start]")){this.online?.start();return;}
      if(e.target.closest("[data-copy-code]"))navigator.clipboard?.writeText(this.online?.code||"").then(()=>this.toast("房間碼已複製")).catch(()=>this.toast(`房間碼：${this.online?.code||""}`));
    });
    document.addEventListener("keydown",e=>{
      if(e.key==="Enter"&&document.body.classList.contains("home-active")&&!e.target.closest("input,select,textarea,button"))this.action("start-home");
    });
    $("#touch-size").addEventListener("input",e=>{this.saveTouchSetting("size",e.target.value);$("#touch-size-value").textContent=`${e.target.value}%`;this.setTouchSettings();});
    $("#touch-opacity").addEventListener("input",e=>{this.saveTouchSetting("opacity",e.target.value);$("#touch-opacity-value").textContent=`${e.target.value}%`;this.setTouchSettings();});
    $("#online-mode").addEventListener("change",()=>{});
    window.addEventListener("beforeunload",()=>this.online?.leave());
  }
  show(name) {
    for(const screen of screens)$(`#${screen}-screen`).classList.toggle("hidden",screen!==name);
    document.body.classList.toggle("home-active",name==="home");
    document.body.classList.toggle("game-active",name==="battle");
    if(name!=="battle"){document.body.classList.remove("mobile-portrait");this.orientationPaused=false;}
    else this.updateOrientationNotice();
  }
  home() {
    this.game?.stop();this.game=null;this.online?.leave();this.online=null;this.onlineSelection=[];
    if(document.fullscreenElement)document.exitFullscreen().catch(()=>this.toast("無法離開全螢幕，請使用瀏覽器控制項。"));
    window.screen?.orientation?.unlock?.();
    $("#pause-overlay").classList.add("hidden");$("#result-overlay").classList.add("hidden");this.show("home");
  }
  openSelect(mode) {this.mode=mode;this.selected=[];this.pickSide=0;this.show("select");$("#select-title").textContent=modeTitles[mode];$("#select-step").textContent=mode==="duel"?"01 / 02":mode==="teams"?"TEAM / 03":"TRAIN / 01";this.renderSelect();}
  selectFighter(id) {
    if(this.mode==="training"){this.selected=[id];}
    else if(this.mode==="teams"){this.selected=this.selected.includes(id)?this.selected.filter(x=>x!==id):this.selected.length<3?[...this.selected,id]:this.selected;}
    else {this.selected[this.pickSide]=id;if(this.pickSide===0)this.pickSide=1;}
    this.renderSelect();
  }
  renderSelect() {
    const root=$("#character-select");root.innerHTML="";
    for(const f of fighters) {
      const slot=this.mode==="duel"?this.selected.indexOf(f.id):this.selected.indexOf(f.id);
      const card=document.createElement("button");card.className=`fighter-card${slot>=0?" selected":""}`;card.dataset.fighter=f.id;
      const mark=this.mode==="duel"&&slot>=0?`P${slot+1} SELECTED`:slot>=0?`TEAM ${slot+1}`:"";
      const icon=f.spriteSheet?`<span class="fighter-icon" style="background-image:url('${f.spriteSheet.src}');background-size:400% 500%;background-position:0 0;background-repeat:no-repeat"></span>`:`<span class="fighter-icon material-symbols-rounded">${f.icon}</span>`;
      card.innerHTML=`<span class="role">${f.role}</span><span class="picked-mark">${mark}</span>${icon}<h3>${f.name}</h3><p>生命 ${f.hp} · 速度 ${Math.round(f.speed/10)}</p>`;
      root.append(card);
    }
    const footer=$("#select-footer");
    const need=this.mode==="teams"?3:this.mode==="duel"?2:1,ready=this.selected.length>=need;
    const slotControls=this.mode==="duel"?`<span class="selection-hint">依序選擇雙方角色：</span><button class="secondary-button" data-pick-side="0">P1 ${this.selected[0]?`<span class="material-symbols-rounded inline-icon">check</span> ${this.nameOf(this.selected[0])}`:"選角色"}</button><button class="secondary-button" data-pick-side="1">CPU ${this.selected[1]?`<span class="material-symbols-rounded inline-icon">check</span> ${this.nameOf(this.selected[1])}`:"選角色"}</button>`:
      `<span class="selection-hint">${this.mode==="teams"?`已選 ${this.selected.length} / 3 名隊員`:"選擇木樁訓練角色"}</span>`;
    const difficulty=this.mode!=="training"?`<label class="selection-hint">CPU 難度<select class="difficulty-select" id="difficulty"><option value="easy" ${this.difficulty==="easy"?"selected":""}>簡單</option><option value="normal" ${this.difficulty==="normal"?"selected":""}>普通</option><option value="hard" ${this.difficulty==="hard"?"selected":""}>困難</option></select></label>`:"";
    footer.innerHTML=`<div>${slotControls}${difficulty}</div><button class="primary-button" data-action="confirm-select" ${ready?"":"disabled"}>進入戰鬥 <span class="material-symbols-rounded inline-icon">arrow_forward</span></button>`;
    const button=footer.querySelector("[data-action=confirm-select]");button.style.opacity=ready?"1":".45";button.style.cursor=ready?"pointer":"not-allowed";
  }
  nameOf(id){return fighters.find(f=>f.id===id)?.name||id;}
  selectedTeams() {
    if(this.mode==="teams") {
      const enemy=fighters.map(f=>f.id).filter(id=>!this.selected.includes(id)).slice(0,3);
      while(enemy.length<3)enemy.push(fighters.find(f=>!enemy.includes(f.id))?.id||"milk");
      return {playerTeam:this.selected,enemyTeam:enemy};
    }
    if(this.mode==="training")return {playerTeam:[this.selected[0]],enemyTeam:["milk"]};
    return {playerTeam:[this.selected[0]],enemyTeam:[this.selected[1]]};
  }
  action(action) {
    if(action==="start-home") {
      if(this.homeMode==="teams"){this.openSelect("teams");return;}
      if(this.homeMode==="training"){
        this.startBattle({mode:"training",playerTeam:[this.homePicks[0]],enemyTeam:["milk"]});
        return;
      }
      this.startBattle({mode:"duel",playerTeam:[this.homePicks[0]],enemyTeam:[this.homePicks[1]]});
      return;
    }
    if(action==="confirm-select") {
      const needed=this.mode==="teams"?3:this.mode==="duel"?2:1;if(this.selected.length<needed)return;
      this.difficulty=$("#difficulty")?.value||"normal";this.startBattle({mode:this.mode,...this.selectedTeams()});return;
    }
    if(action==="pause")this.togglePause();
    if(action==="resume"){this.game?.resume();$("#pause-overlay").classList.add("hidden");}
    if(action==="toggle-touch-controls"){this.setTouchControlsVisible(!this.touchControlsVisible);return;}
    if(action==="toggle-touch-lock"){this.setTouchControlsLocked(!this.touchControlsLocked);return;}
    if(action==="fullscreen"){this.toggleFullscreen();return;}
    if(action==="orientation-fullscreen"){this.enterFullscreen();return;}
    if(action==="restart"||action==="rematch"){
      if(this.online&&this.game){this.online.restart();this.toast("已提出重新開始，等待對手同意。");$("#result-copy").textContent="已提出重新開始，等待對手同意。";}
      else {this.game?.restart();$("#result-overlay").classList.add("hidden");$("#pause-overlay").classList.add("hidden");}
    }
    if(action==="reset-keys"){this.controls.reset();this.renderKeySettings();this.toast("已恢復預設按鍵");}
  }
  async enterFullscreen() {
    if(document.fullscreenElement){await this.requestLandscape();return;}
    if(!document.documentElement.requestFullscreen){this.toast("此瀏覽器不支援全螢幕模式。");return;}
    try {
      await document.documentElement.requestFullscreen({navigationUI:"hide"});
      await this.requestLandscape();
    } catch {this.toast("全螢幕無法啟用，請確認瀏覽器權限後重試。");}
  }
  async toggleFullscreen() {
    if(document.fullscreenElement) {
      try {await document.exitFullscreen();}
      catch {this.toast("無法離開全螢幕，請使用瀏覽器的返回手勢。");}
      return;
    }
    await this.enterFullscreen();
  }
  async requestLandscape() {
    if(!this.isMobile()||!window.screen?.orientation?.lock)return;
    try {await window.screen.orientation.lock("landscape");}
    catch {this.updateOrientationNotice();}
  }
  isMobile() {
    return navigator.maxTouchPoints>0||"ontouchstart" in window||
      window.matchMedia("(any-pointer: coarse)").matches||window.matchMedia("(max-width: 850px)").matches;
  }
  updateOrientationNotice() {
    const portrait=window.matchMedia("(orientation: portrait)").matches;
    document.body.classList.toggle("touch-device",Boolean(this.game&&this.isMobile()));
    this.updateTouchToggle();
    const needsRotate=Boolean(this.game&&this.isMobile()&&portrait);
    document.body.classList.toggle("mobile-portrait",needsRotate);
    if(needsRotate&&this.game&&!this.game.paused&&!this.game.finished){this.game.pause();this.orientationPaused=true;}
    else if(!needsRotate&&this.orientationPaused){this.orientationPaused=false;this.game?.resume();}
  }
  setTouchControlsVisible(visible) {
    this.touchControlsVisible=visible;
    try {localStorage.setItem("milk-brawl-touch-visible",String(visible));}
    catch {this.toast("無法儲存觸控按鈕設定。");}
    this.updateTouchToggle();
    if(!visible)this.controls.clearTouch();
  }
  updateTouchToggle() {
    const root=$("#touch-controls"),button=$("[data-action=toggle-touch-controls]");
    if(root)root.classList.toggle("hidden",!this.touchControlsVisible);
    if(button){button.textContent=this.touchControlsVisible?"觸控：顯示":"觸控：隱藏";button.setAttribute("aria-pressed",String(this.touchControlsVisible));}
  }
  setTouchControlsLocked(locked) {
    this.touchControlsLocked=locked;
    this.controls.clearTouch();
    let message=locked?"觸控按鈕位置已鎖定。":"已解鎖按鈕，按住並拖曳可調整位置。";
    try {localStorage.setItem("milk-brawl-touch-locked",String(locked));}
    catch {message="無法儲存按鈕鎖定設定，本次遊戲仍會套用。";}
    this.updateTouchLock();
    this.toast(message);
  }
  updateTouchLock() {
    const root=$("#touch-controls"),button=$("[data-action=toggle-touch-lock]");
    if(root){root.classList.toggle("layout-locked",this.touchControlsLocked);root.classList.toggle("layout-unlocked",!this.touchControlsLocked);}
    if(button){
      button.innerHTML=this.touchControlsLocked?"<span class=\"material-symbols-rounded\">lock</span> 已鎖定":"<span class=\"material-symbols-rounded\">lock_open</span> 編輯中";
      button.setAttribute("aria-label",this.touchControlsLocked?"目前已鎖定；點擊解鎖按鈕排版":"目前可拖曳；點擊鎖定按鈕位置");
      button.setAttribute("aria-pressed",String(this.touchControlsLocked));
      button.title=this.touchControlsLocked?"解鎖後可拖曳調整按鈕":"鎖定按鈕位置，避免遊玩時誤拖";
    }
  }
  updateFullscreenButton() {
    const active=Boolean(document.fullscreenElement);
    document.documentElement.classList.toggle("game-fullscreen",active);
    document.querySelectorAll("[data-action=fullscreen]").forEach(button=>{
      if(button.classList.contains("home-fullscreen")) {
        button.textContent=active?"fullscreen_exit":"fullscreen";
        button.setAttribute("aria-label",active?"離開全螢幕":"切換全螢幕");
        button.title=active?"離開全螢幕":"切換全螢幕";
      } else {
        button.innerHTML=active?"<span class=\"material-symbols-rounded\">fullscreen_exit</span> 離開全螢幕":"<span class=\"material-symbols-rounded\">fullscreen</span> 全螢幕";
      }
      button.setAttribute("aria-pressed",String(active));
    });
    this.updateOrientationNotice();
  }
  startBattle(config,network=null) {
    this.game?.stop();this.game=null;
    this.show("battle");$("#pause-overlay").classList.add("hidden");$("#result-overlay").classList.add("hidden");
    $("#battle-mode-label").textContent=modeNames[config.mode];$("#training-tools").classList.toggle("hidden",config.mode!=="training");
    $("#battle-hint").classList.toggle("hidden",Boolean(network));this.buildTouch();
    this.game=new Game({canvas:$("#arena"),config,controls:this.controls,difficulty:this.difficulty,network,onEnd:result=>this.showResult(result),onRound:result=>{this.toast(result.winner===-1?"雙方同時淘汰，下一組上場！":`${result.winner===this.game?.localSide?"我方":"對手"}勝出，下一組上場！`);requestAnimationFrame(()=>this.updateTouchSkillNames());},onTraining:stats=>{const el=$("#training-stats");if(el)el.textContent=`單次 ${stats.damage}　COMBO ${stats.combo}　總傷害 ${Math.floor(stats.total)}`;}});
    this.updateTouchSkillNames();
    this.updateOrientationNotice();
    if(this.isMobile()&&!network)void this.enterFullscreen();
    else void this.requestLandscape();
  }
  showResult({winner}) {
    const localWinner=this.online&&winner!==-1?winner===this.game.localSide:!this.online&&winner===0;
    $("#result-title").textContent=winner===-1?"平手！":localWinner?"勝利！":"敗北…";
    $("#result-copy").textContent=this.game.mode==="training"?"訓練繼續中，重置木樁即可再次練習。":winner===-1?"雙方同時倒下。再來一場！":localWinner?"楷氣十足！你贏得這場對戰。":"這次差一點！調整策略再挑戰。";
    $("#result-overlay").classList.remove("hidden");
  }
  togglePause(){if(!this.game||this.game.finished)return;if(this.game.paused){this.game.resume();this.online?.setPaused(false);$("#pause-overlay").classList.add("hidden");}else{this.game.pause();this.online?.setPaused(true);$("#pause-overlay").classList.remove("hidden");}}
  renderKeySettings() {
    $("#key-bindings").innerHTML=this.controls.rows().map(r=>`<div class="key-row"><span>${r.label}</span><button data-bind="${r.action}">${r.key}</button></div>`).join("");
  }
  renderHome() {
    const modeLabels={duel:"人機對戰",teams:"選擇隊伍",training:"開始訓練"};
    document.querySelectorAll("[data-home-mode]").forEach(button=>{
      const active=button.dataset.homeMode===this.homeMode;
      button.classList.toggle("active",active);
      button.setAttribute("aria-pressed",String(active));
    });
    document.querySelectorAll("[data-home-difficulty]").forEach(button=>{
      const active=button.dataset.homeDifficulty===this.difficulty;
      button.classList.toggle("active",active);
      button.setAttribute("aria-pressed",String(active));
    });
    $(".home-difficulty").classList.toggle("hidden",this.homeMode==="training");
    $("#home-start-label").textContent=modeLabels[this.homeMode];
    for(const [side,key] of [[0,"player"],[1,"cpu"]]) {
      const fighter=fighters.find(item=>item.id===this.homePicks[side])||fighters[0];
      const portrait=$(`#home-portrait-${key}`);portrait.replaceChildren();
      if(fighter.spriteSheet) {
        const sprite=document.createElement("span");sprite.className="home-sprite";
        sprite.style.backgroundImage=`url("${fighter.spriteSheet.src}")`;
        portrait.append(sprite);
      } else {
        const icon=document.createElement("span");icon.className="home-fighter-icon material-symbols-rounded";icon.textContent=fighter.icon;
        portrait.append(icon);
      }
      $(`#home-name-${key}`).textContent=fighter.name;
      $(`#home-info-${key}`).textContent=`${fighter.role}　·　${fighter.skills.slice(0,2).map(skill=>skill.name).join("・")}`;
      const roster=$(`#home-roster-${key}`);roster.replaceChildren();
      for(const item of fighters) {
        const button=document.createElement("button");button.className=`home-roster-pick${item.id===fighter.id?" selected":""}`;
        button.dataset.homeSide=String(side);button.dataset.homePick=item.id;button.setAttribute("aria-label",`${key==="player"?"玩家":"CPU"}：${item.name}`);
        if(item.spriteSheet) {
          const sprite=document.createElement("span");sprite.className="roster-sprite";sprite.style.backgroundImage=`url("${item.spriteSheet.src}")`;button.append(sprite);
        } else {
          const icon=document.createElement("span");icon.className="material-symbols-rounded";icon.textContent=item.icon;button.append(icon);
        }
        button.title=item.name;
        const name=document.createElement("small");name.textContent=item.name;button.append(name);roster.append(button);
      }
    }
  }
  buildTouch() {
    const root=$("#touch-controls");root.innerHTML=`<button class="touch-button jump material-symbols-rounded" data-touch="jump" aria-label="跳躍">keyboard_arrow_up</button><div class="touch-group directional" data-touch-group="left"><button class="touch-button material-symbols-rounded" data-touch="left" aria-label="向左移動">chevron_left</button><button class="touch-button material-symbols-rounded" data-touch="right" aria-label="向右移動">chevron_right</button></div><div class="touch-group right touch-actions" data-touch-group="right"><button class="touch-button material-symbols-rounded" data-touch="guard" aria-label="防禦">shield</button><button class="touch-button attack material-symbols-rounded" data-touch="attack" aria-label="攻擊">swords</button></div><div class="touch-group right touch-skills" data-touch-group="skills"><button class="touch-button skill" data-touch="skill1"></button><button class="touch-button skill" data-touch="skill2"></button><button class="touch-button skill" data-touch="skill3"></button></div>`;
    let active=null;
    root.querySelectorAll("[data-touch]").forEach(button=>{
      button.addEventListener("pointerdown",e=>{e.preventDefault();button.setPointerCapture(e.pointerId);const r=button.getBoundingClientRect();active={button,x:e.clientX,y:e.clientY,offsetX:e.clientX-r.left,offsetY:e.clientY-r.top,moved:false,locked:this.touchControlsLocked};if(active.locked){button.classList.add("active");this.controls.touch(button.dataset.touch,true);}});
      button.addEventListener("pointermove",e=>{
        if(!active||active.button!==button||active.locked||this.touchControlsLocked)return;
        const dx=e.clientX-active.x,dy=e.clientY-active.y;
        if(Math.abs(dx)+Math.abs(dy)>12){
          if(!active.moved){active.moved=true;button.classList.remove("active");root.append(button);}
          const box=root.getBoundingClientRect(),r=button.getBoundingClientRect();
          const left=Math.max(0,Math.min(box.width-r.width,e.clientX-box.left-active.offsetX));
          const top=Math.max(0,Math.min(box.height-r.height,e.clientY-box.top-active.offsetY));
          button.style.position="absolute";button.style.left=`${left/box.width*100}%`;button.style.top=`${top/box.height*100}%`;button.style.right="auto";button.style.bottom="auto";
          localStorage.setItem(`milk-brawl-touch-button-${button.dataset.touch}`,JSON.stringify({left:button.style.left,top:button.style.top}));
        }
      });
      const up=()=>{if(!active||active.button!==button)return;if(active.locked)this.controls.touch(button.dataset.touch,false);else if(!active.moved){this.controls.touch(button.dataset.touch,true);this.controls.touch(button.dataset.touch,false);}button.classList.remove("active");active=null;};button.addEventListener("pointerup",up);button.addEventListener("pointercancel",up);
    });
    for(const button of [...root.querySelectorAll("[data-touch]")]){try{const pos=JSON.parse(localStorage.getItem(`milk-brawl-touch-button-${button.dataset.touch}`)||"null");if(pos){root.append(button);button.style.position="absolute";button.style.left=pos.left;button.style.top=pos.top;button.style.right="auto";button.style.bottom="auto";}}catch{}}
    this.setTouchSettings();
    this.updateTouchToggle();
    this.updateTouchLock();
  }
  updateTouchSkillNames() {
    const fighter=this.game?.fighters[0];
    if(!fighter)return;
    $("#touch-controls").querySelectorAll(".touch-button.skill").forEach((button,index)=>{
      const name=fighter.character.skills[index]?.name||`技能${index+1}`;
      button.textContent=name;
      button.title=name;
      button.setAttribute("aria-label",name);
    });
  }
  renderTouch(){this.buildTouch();}
  saveTouchSetting(name,value){try{const data=JSON.parse(localStorage.getItem("milk-brawl-touch-settings")||"{}");data[name]=Number(value);localStorage.setItem("milk-brawl-touch-settings",JSON.stringify(data));}catch{}}
  setTouchSettings(){
    let data={};try{data=JSON.parse(localStorage.getItem("milk-brawl-touch-settings")||"{}");}catch{}
    const size=data.size||100,opacity=data.opacity||72;
    $("#touch-size").value=size;$("#touch-size-value").textContent=`${size}%`;$("#touch-opacity").value=opacity;$("#touch-opacity-value").textContent=`${opacity}%`;
    $("#touch-controls").style.setProperty("--touch-size",`${size/100}`);$("#touch-controls").style.setProperty("--touch-opacity",`${opacity/100}`);
    $("#touch-controls").querySelectorAll(".touch-button").forEach(button=>{const diameter=button.classList.contains("skill")?76:84;button.style.width=`${diameter*size/100}px`;button.style.height=`${diameter*size/100}px`;button.style.opacity=opacity/100;});
  }
  toast(text){const box=$("#toast");box.textContent=text;box.classList.remove("hidden");clearTimeout(this.toastTimer);this.toastTimer=setTimeout(()=>box.classList.add("hidden"),2200);}
  ensureOnline(){
    if(this.online)return this.online;
    this.online=new Multiplayer(text=>{$("#online-status").textContent=text;});
    this.online.on("room",room=>this.renderRoom(room.players));
    this.online.on("players",data=>this.renderRoom(data.players));
    this.online.on("error",()=>{});
    this.online.on("started",data=>{
      const mine=data.lineup[this.online.side],enemy=data.lineup[1-this.online.side];
      this.difficulty="normal";this.startBattle({mode:data.mode,playerTeam:mine,enemyTeam:enemy,localSide:this.online.side},this.online);
    });
    this.online.on("round",data=>this.game?.onRound({winner:data.winner}));
    this.online.on("result",data=>this.game?.applyNetworkResult(data.winner));
    this.online.on("restart",()=>{this.game?.restart();$("#result-overlay").classList.add("hidden");$("#pause-overlay").classList.add("hidden");});
    this.online.on("pause",data=>{if(data.side===this.online.side||!this.game)return;if(data.value){this.game.pause();$("#pause-overlay").classList.remove("hidden");}else{this.game.resume();$("#pause-overlay").classList.add("hidden");}});
    this.online.on("disconnected",()=>{
      if(!$("#online-screen").classList.contains("hidden"))$("#room-panel").classList.add("hidden");
      if(this.game&&!this.game.finished&&this.online){this.game.pause();this.game.finished=true;$("#result-title").textContent="好友已離線";$("#result-copy").textContent="連線中斷，對戰已結束。";$("#result-overlay [data-action=rematch]").classList.add("hidden");$("#result-overlay").classList.remove("hidden");}
    });
    return this.online;
  }
  async onlineAction(action) {
    const network=this.ensureOnline();
    try {
      this.onlineSelection=[];
      if(action==="create")await network.create($("#online-mode").value);
      else {const code=$("#room-code-input").value.trim();if(!/^\d{6}$/.test(code)){this.toast("請輸入六位數房間碼");return;}await network.join(code);}
    } catch(error){$("#online-status").textContent=error.message;return;}
  }
  renderRoom(players) {
    const panel=$("#room-panel");panel.classList.remove("hidden");
    const local=players.find(p=>p.side===this.online.side);this.localReady=!!local?.ready;
    const labels=players.map((p,i)=>`<span class="room-player${p.ready?" ready":""}">P${i+1} ${p.ready?"<span class=\"material-symbols-rounded inline-icon\">check_circle</span> 已準備":"<span class=\"material-symbols-rounded inline-icon\">radio_button_unchecked</span> 等待中"}<small>${p.characters.map(id=>this.nameOf(id)).join("、")||"尚未選角"}</small></span>`).join("");
    const readyText=this.localReady?"取消準備":"準備完成";
    const host=this.online.side===0,full=players.length===2,allReady=full&&players.every(p=>p.ready);
    const slots=this.online.mode==="teams"?3:1;
    panel.innerHTML=`<div class="eyebrow">ROOM CODE</div><button class="room-code" data-copy-code>${this.online.code} <span class="material-symbols-rounded inline-icon">content_copy</span></button><div class="room-players">${labels||"等待玩家加入…"}</div>
      <label class="selection-hint">選擇${slots===3?"三名隊員":"出戰角色"}
      <select id="room-character" ${slots===3?"multiple size=5":""}>${fighters.map(f=>`<option value="${f.id}">${f.name} · ${f.role}</option>`).join("")}</select></label>
      <div><button class="secondary-button" data-room-ready>${readyText}</button>${host?`<button class="primary-button" data-room-start ${allReady?"":"disabled"} style="opacity:${allReady?1:.45}">開始對戰 <span class="material-symbols-rounded inline-icon">arrow_forward</span></button>`:""}</div>
      ${!full?"<p>等待好友輸入房間碼加入…</p>":""}`;
    const select=panel.querySelector("#room-character");
    if(slots===1){select.value=this.onlineSelection[0]||fighters[0].id;}
    if(slots===3)for(const option of select.options)option.selected=this.onlineSelection.includes(option.value);
    select.addEventListener("change",()=>{
      const values=slots===1?[select.value]:[...select.selectedOptions].map(o=>o.value).slice(0,3);
      if(values.length!==slots){this.toast(`請選擇${slots}名不同角色`);return;}
      this.onlineSelection=values;
      try{this.online.setCharacters(values);}catch(error){this.toast(error.message);}
    });
    if(!this.onlineSelection.length){this.onlineSelection=slots===1?[fighters[0].id]:fighters.slice(0,3).map(f=>f.id);try{this.online.setCharacters(this.onlineSelection);}catch{}}
  }
}
