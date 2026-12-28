import {fighterById} from "./characters.js";
import {FighterAI} from "./ai.js";

const W=1000,H=560,FLOOR=438,STEP=1/60,GRAVITY=1450;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const rectHit=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
const spriteImages=new Map();

function getSpriteImage(src) {
  if(typeof Image==="undefined")return null;
  let image=spriteImages.get(src);
  if(!image){image=new Image();image.src=src;spriteImages.set(src,image);}
  return image.complete&&image.naturalWidth?image:null;
}

class Fighter {
  constructor(id,side,x) {
    this.character=fighterById(id);this.side=side;this.x=x;this.y=FLOOR;this.vx=0;this.vy=0;this.w=48;this.h=106;
    this.maxHp=this.character.hp;this.hp=this.maxHp;this.energy=40;this.cooldowns=[0,0,0];this.facing=side===0?1:-1;
    this.grounded=true;this.stun=0;this.invulnerable=0;this.guard=false;this.shield=0;this.attack=null;this.recovery=0;
    this.combo=0;this.comboTimer=0;this.controlledFor=0;this.armorTimer=0;this.totalDamage=0;this.attackSerial=0;
  }
  resetTransient() {
    this.vx=0;this.vy=0;this.y=FLOOR;this.stun=0;this.invulnerable=0;this.guard=false;this.shield=0;this.attack=null;
    this.recovery=0;this.combo=0;this.comboTimer=0;this.controlledFor=0;this.armorTimer=0;this.cooldowns=[0,0,0];this.energy=40;
  }
}

export class Game {
  constructor({canvas,config,controls,difficulty="normal",network=null,onEnd=()=>{},onTraining=()=>{},onRound=()=>{}}) {
    this.canvas=canvas;this.ctx=canvas.getContext("2d");this.config=config;this.controls=controls;this.difficulty=difficulty;this.network=network;
    this.onEnd=onEnd;this.onTraining=onTraining;this.onRound=onRound;this.mode=config.mode;this.localSide=config.localSide??0;
    this.playerTeam=[...(config.playerTeam||[config.playerId||"milk"])];this.enemyTeam=[...(config.enemyTeam||[config.enemyId||"strawberry"])];
    this.teams=this.localSide===0?[this.playerTeam,this.enemyTeam]:[this.enemyTeam,this.playerTeam];
    this.side0Index=0;this.side1Index=0;this.timer=this.mode==="training"?Infinity:110;this.elapsed=0;this.active=true;this.paused=false;this.finished=false;
    this.ai=new FighterAI(difficulty);this.projectiles=[];this.effects=[];this.shake=0;this.damageWindow=0;this.trainingDamage=0;this.trainingCombo=0;this.accumulator=0;this.lastFrame=0;
    this.remoteProjectiles=[];this.remoteEffects=[];this.remoteAttackHits=new Set();this.remoteProjectileHits=new Set();
    this.fighters=[new Fighter(this.teams[0][0],0,310),new Fighter(this.teams[1][0],1,690)];
    if(this.mode==="training"){this.fighters[1].character={...this.fighters[1].character,name:"訓練木樁",icon:"gps_fixed",color:"#c8ccd8",accent:"#f9d66b",hp:99999,speed:0,jump:0,power:0,guard:0,skills:[]};this.fighters[1].maxHp=99999;this.fighters[1].hp=99999;}
    this.frame=this.frame.bind(this);this.raf=requestAnimationFrame(this.frame);
  }
  frame(now) {
    if(!this.active)return;
    if(!this.lastFrame)this.lastFrame=now;
    const dt=Math.min(.1,(now-this.lastFrame)/1000);this.lastFrame=now;
    if(this.network) {
      this.applyNetworkState(this.network.consumeState());
      if(!this.paused&&!this.finished) {
        this.accumulator=Math.min(this.accumulator+dt,.25);
        while(this.accumulator>=STEP){this.updateNetwork(STEP);this.network.sendInput(this.readLocalInput());this.accumulator-=STEP;}
      }
      if(!this.finished)this.network.sendState(this.networkState());
    } else if(!this.paused&&!this.finished) {
      this.accumulator=Math.min(this.accumulator+dt,.25);
      while(this.accumulator>=STEP){this.update(STEP);this.accumulator-=STEP;}
    }
    this.render();this.raf=requestAnimationFrame(this.frame);
  }
  inputsFor(f) {
    if(this.network) {
      if(f.side===this.localSide) {
        const input=this.readLocalInput();
        this.network.sendInput(input);return input;
      }
      return this.network.consumeRemoteInput();
    }
    if(f.side===0)return this.readLocalInput();
    if(this.mode==="training")return {left:false,right:false,guard:false,jump:false,attack:false,skill:-1};
    return this.ai.decide(f,this.fighters[0],STEP);
  }
  readLocalInput() {
    const c=this.controls,skills=[c.consume("skill1"),c.consume("skill2"),c.consume("skill3")];
    return {left:c.actionDown("left"),right:c.actionDown("right"),guard:c.actionDown("guard"),jump:c.consume("jump"),attack:c.consume("attack"),skill:skills.indexOf(true)};
  }
  update(dt) {
    if(!this.finished&&this.timer!==Infinity){this.timer=Math.max(0,this.timer-dt);if(this.timer===0){this.finish(this.fighters[0].hp===this.fighters[1].hp?-1:this.fighters[0].hp>this.fighters[1].hp?0:1);return;}}
    this.elapsed+=dt;this.damageWindow=Math.max(0,this.damageWindow-dt);this.shake=Math.max(0,this.shake-dt);
    for(let i=0;i<2;i++)this.updateFighter(this.fighters[i],this.inputsFor(this.fighters[i]),dt);
    this.separateFighters();
    for(const f of this.fighters)if(f.attack)this.resolveAttack(f);
    this.updateProjectiles(dt);
    for(const fx of this.effects)fx.life-=dt;
    this.effects=this.effects.filter(fx=>fx.life>0);
    if(this.mode==="training")this.onTraining({damage:this.trainingDamage,combo:this.trainingCombo,total:this.fighters[0].totalDamage});
    else this.handleKnockout();
    if(this.network&&this.localSide===0&&!this.finished)this.network.sendState(this.networkState());
  }
  updateFighter(f,input,dt) {
    f.cooldowns=f.cooldowns.map(t=>Math.max(0,t-dt));f.recovery=Math.max(0,f.recovery-dt);f.invulnerable=Math.max(0,f.invulnerable-dt);
    f.shield=Math.max(0,f.shield-dt);f.armorTimer=Math.max(0,f.armorTimer-dt);f.comboTimer=Math.max(0,f.comboTimer-dt);
    if(f.comboTimer===0&&f.combo>0){f.combo=0;f.normalChain=0;}
    f.energy=Math.min(100,f.energy+dt*4.2);
    const enemy=this.fighters[1-f.side];
    if(!f.guard&&!(f.attack&&f.attack.kind==="guard"))f.facing=enemy.x>=f.x?1:-1;
    f.guard=!!input.guard&&f.grounded&&f.stun<=0&&!f.attack;
    if(f.guard)f.vx*=Math.pow(.08,dt);
    if(f.stun>0){f.stun=Math.max(0,f.stun-dt);f.vx*=Math.pow(.26,dt);}
    else {
      const moving=(input.right?1:0)-(input.left?1:0);
      if(moving&&!f.guard)f.vx=moving*f.character.speed;
      else if(!f.guard)f.vx*=Math.pow(.015,dt);
      if(input.jump&&f.grounded&&!f.guard){f.vy=-f.character.jump;f.grounded=false;this.effect(f.x,f.y,"jump","#fff2b0",.22);}
      if(input.skill>=0)this.startSkill(f,input.skill);
      if(input.attack&&!f.attack&&f.recovery<=0)this.startAttack(f);
    }
    if(f.attack) {
      f.attack.timer+=dt;
      if(f.attack.kind==="dash"&&f.attack.timer<.18)f.vx=f.facing*f.character.speed*1.65;
      if(f.attack.timer>=f.attack.duration){f.recovery=f.attack.recovery;f.attack=null;}
    }
    f.x+=f.vx*dt;f.y+=f.vy*dt;
    if(!f.grounded){f.vy+=GRAVITY*dt;if(f.y>=FLOOR){f.y=FLOOR;f.vy=0;f.grounded=true;}}
    f.x=clamp(f.x,65,W-65);
  }
  startAttack(f) {
    const n=(f.normalChain||0)%3, base=[3,3,6][n];
    f.attackSerial=(f.attackSerial||0)+1;
    f.normalChain=n+1;f.attack={kind:"normal",serial:f.attackSerial,timer:0,duration:.39,activeStart:.1,activeEnd:.2,recovery:.13,damage:base*f.character.power,range:92,knockback:n===2?420:190,hit:false,comboStep:n};
  }
  startSkill(f,index) {
    const skill=f.character.skills[index];if(!skill||f.cooldowns[index]>0||f.energy<skill.cost)return;
    f.attackSerial=(f.attackSerial||0)+1;
    f.energy-=skill.cost;f.cooldowns[index]=skill.cooldown;
    if(skill.kind==="shield"){f.shield=skill.duration;this.effect(f.x,f.y,"shield",f.character.accent,.75);return;}
    if(skill.kind==="projectile"){this.projectiles.push({side:f.side,x:f.x+f.facing*38,y:f.y-61,vx:f.facing*skill.speed,damage:skill.damage*f.character.power,knockback:skill.knockback,life:2.2,radius:14,color:f.character.accent,hit:false});this.effect(f.x+f.facing*34,f.y-62,"spark",f.character.accent,.25);return;}
    const range=skill.range||110;
    f.attack={kind:skill.kind,serial:f.attackSerial,timer:0,duration:skill.kind==="burst" ? .48 : .35,activeStart:skill.kind==="burst" ? .15 : .06,activeEnd:.3,recovery:.18,damage:skill.damage*f.character.power,range,knockback:skill.knockback||250,hit:false,skill:index};
    if(skill.kind==="dash")f.vx=f.facing*f.character.speed*1.8;
    this.effect(f.x+f.facing*42,f.y-52,"spark",f.character.accent,.3);
  }
  resolveAttack(f) {
    const a=f.attack,target=this.fighters[1-f.side];
    if(a.hit||a.timer<a.activeStart||a.timer>a.activeEnd||target.hp<=0)return;
    const horizontal=Math.abs(target.x-f.x);
    const vertical=Math.abs((target.y-target.h/2)-(f.y-f.h/2));
    if(horizontal>(a.range||90)||vertical>105)return;
    if(a.kind==="burst"&&horizontal>(a.range||160))return;
    this.hit(f,target,a.damage,a.knockback||200,a.kind);
    a.hit=true;
    this.effect((f.x+target.x)/2,FLOOR-80,"impact",target.character.accent,.35);
  }
  hit(attacker,target,baseDamage,knockback,kind) {
    if(target.invulnerable>0)return;
    const towardAttacker=Math.sign(attacker.x-target.x);
    const shielded=target.shield>0;
    const blocked=shielded||(target.guard&&target.facing===towardAttacker);
    const armored=target.armorTimer>0;
    let damage=baseDamage*Math.max(.5,1-.1*Math.max(0,attacker.combo-2));
    if(blocked)damage*=shielded?Math.min(.35,target.character.guard):target.character.guard;
    if(armored)damage*=.55;
    target.hp=Math.max(0,target.hp-damage);
    attacker.energy=Math.min(100,attacker.energy+(blocked?3:8));
    attacker.combo++;attacker.comboTimer=1.35;
    attacker.totalDamage+=damage;target.stun=armored ? 0 : blocked ? .06 : kind==="normal"&&knockback>350 ? .32 : .2;
    if(!blocked&&!armored){target.vx=towardAttacker*knockback*(target.character.guard);if(knockback>350){target.vy=-220;target.grounded=false;}}
    else if(armored)target.vx*=.35;
    else target.vx=towardAttacker*80;
    target.invulnerable=blocked ? .08 : .2;target.controlledFor+=target.stun;
    if(target.controlledFor>=3){target.armorTimer=.6;target.controlledFor=0;this.effect(target.x,target.y-75,"shield","#fff",.6);}
    if(this.mode==="training"&&attacker.side===0){this.trainingDamage=Math.round(damage);this.trainingCombo=attacker.combo;}
    this.shake=.1;
    if(target.hp<=0&&this.mode==="training"){target.hp=target.maxHp;target.invulnerable=1;target.x=700;}
  }
  updateProjectiles(dt) {
    for(const p of this.projectiles) {
      p.x+=p.vx*dt;p.life-=dt;
      const target=this.fighters[1-p.side];
      if(!p.hit&&target.hp>0&&Math.abs(p.x-target.x)<p.radius+28&&Math.abs(p.y-(target.y-target.h/2))<65) {
        const owner=this.fighters[p.side];this.hit(owner,target,p.damage,p.knockback,"projectile");p.hit=true;p.life=0;this.effect(p.x,p.y,"impact",p.color,.3);
      }
    }
    this.projectiles=this.projectiles.filter(p=>p.life>0&&p.x>-40&&p.x<W+40);
  }
  separateFighters(localSide=null) {
    const [a,b]=this.fighters;
    if(Math.abs(a.x-b.x)<53&&Math.abs(a.y-b.y)<90){
      const sign=a.x<b.x?-1:1,overlap=53-Math.abs(a.x-b.x);
      const distance=localSide===null?overlap/2:overlap;
      if(localSide!==1)a.x=clamp(a.x+sign*distance,65,W-65);
      if(localSide!==0)b.x=clamp(b.x-sign*distance,65,W-65);
    }
  }
  effect(x,y,type,color,life){this.effects.push({x,y,type,color,life,max:life,side:this.network?this.localSide:undefined});}
  updateNetwork(dt) {
    const local=this.fighters[this.localSide];
    if(this.localSide===0&&!this.finished&&this.timer!==Infinity){
      this.timer=Math.max(0,this.timer-dt);
      if(this.timer===0){this.finish(this.fighters[0].hp===this.fighters[1].hp?-1:this.fighters[0].hp>this.fighters[1].hp?0:1);return;}
    }
    this.elapsed+=dt;this.shake=Math.max(0,this.shake-dt);
    this.updateFighter(local,this.readLocalInput(),dt);
    this.separateFighters(this.localSide);
    this.handleRemoteAttack();
    this.handleRemoteProjectiles();

    for(const p of this.projectiles)if(p.side===this.localSide){p.x+=p.vx*dt;p.life-=dt;}
    this.projectiles=this.projectiles.filter(p=>p.side!==this.localSide||p.life>0&&p.x>-40&&p.x<W+40);
    for(const fx of this.effects)if(fx.side===this.localSide||fx.side===undefined)fx.life-=dt;
    this.effects=this.effects.filter(fx=>(fx.side!==undefined&&fx.side!==this.localSide)||fx.life>0);
    if(this.mode!=="training")this.handleKnockout();
    if(this.mode==="training")this.onTraining({damage:this.trainingDamage,combo:this.trainingCombo,total:local.totalDamage});
  }
  handleRemoteAttack() {
    const local=this.fighters[this.localSide],remote=this.fighters[1-this.localSide];
    const attack=remote.attack;if(!attack||attack.timer<attack.activeStart||attack.timer>attack.activeEnd)return;
    const key=`${1-this.localSide}:${attack.serial||0}:${attack.kind}`;
    if(this.remoteAttackHits.has(key))return;
    const horizontal=Math.abs(remote.x-local.x),vertical=Math.abs((remote.y-local.h/2)-(local.y-local.h/2));
    if(horizontal>(attack.range||90)||vertical>105)return;
    this.remoteAttackHits.add(key);
    this.hit(remote,local,attack.damage||0,attack.knockback||200,attack.kind||"normal");
  }
  handleRemoteProjectiles() {
    const local=this.fighters[this.localSide];
    for(const p of this.remoteProjectiles){
      if(p.hit||p.side===this.localSide)continue;
      const key=`${p.side}:${p.id||`${p.x}:${p.y}:${p.vx}`}`;
      if(this.remoteProjectileHits.has(key))continue;
      if(Math.abs(p.x-local.x)<p.radius+28&&Math.abs(p.y-(local.y-local.h/2))<65){
        this.remoteProjectileHits.add(key);
        const owner=this.fighters[1-this.localSide];
        this.hit(owner,local,p.damage||0,p.knockback||200,"projectile");
      }
    }
  }
  networkState() {
    const fighterFields=["x","y","vx","vy","hp","energy","cooldowns","facing","grounded","stun","invulnerable","guard","shield","attack","recovery","combo","comboTimer","controlledFor","armorTimer","totalDamage","normalChain","attackSerial"];
    const local=this.fighters[this.localSide];
    const fighter={characterId:local.character.id,...Object.fromEntries(fighterFields.map(key=>[key,Array.isArray(local[key])?[...local[key]]:local[key]&&typeof local[key]==="object"?{...local[key]}:local[key]]))};
    return {
      side:this.localSide,elapsed:this.elapsed,timer:this.timer,side0Index:this.side0Index,side1Index:this.side1Index,shake:this.shake,
      fighter,projectiles:this.projectiles.filter(p=>p.side===this.localSide).map(p=>({...p,side:this.localSide})),
      effects:this.effects.filter(fx=>fx.side===this.localSide||fx.side===undefined).map(fx=>({...fx,side:this.localSide}))
    };
  }
  applyNetworkState(state) {
    if(!state||!state.fighter||!Number.isFinite(state.side)||state.side===this.localSide)return;
    if(!Number.isFinite(state.elapsed)||!Number.isFinite(state.timer))return;
    if(state.side===0||this.localSide===1){this.elapsed=state.elapsed;this.timer=state.timer;}
    this.side0Index=state.side0Index;this.side1Index=state.side1Index;this.shake=state.shake||0;
    const source=state.fighter,fighter=this.fighters[state.side];
    if(!source||!Array.isArray(source.cooldowns)||source.cooldowns.length!==3)return;
    if(typeof source.characterId==="string"&&source.characterId!==fighter.character.id){fighter.character=fighterById(source.characterId);fighter.maxHp=fighter.character.hp;}
    const {characterId,...fighterState}=source;
    Object.assign(fighter,fighterState,{cooldowns:[...source.cooldowns],attack:source.attack?{...source.attack}:null});
    this.remoteProjectiles=Array.isArray(state.projectiles)?state.projectiles.map(p=>({...p,side:state.side})):[];
    this.remoteEffects=Array.isArray(state.effects)?state.effects.map(fx=>({...fx,side:state.side})):[];
    this.projectiles=[...this.projectiles.filter(p=>p.side===this.localSide),...this.remoteProjectiles];
    this.effects=[...this.effects.filter(fx=>fx.side===this.localSide||fx.side===undefined).map(fx=>({...fx,side:this.localSide})),...this.remoteEffects];
  }
  resetTraining(action) {
    const a=this.fighters[0],d=this.fighters[1];
    if(action==="reset"){a.x=310;d.x=690;a.y=d.y=FLOOR;a.vx=a.vy=d.vx=d.vy=0;}
    if(action==="refill"){a.hp=a.maxHp;a.energy=100;d.hp=d.maxHp;}
    if(action==="cooldowns")a.cooldowns=[0,0,0];
    a.attack=null;a.stun=d.stun=0;a.recovery=0;this.projectiles=[];
  }
  finish(winner) {
    if(this.network&&this.finished)return;
    this.finished=true;
    if(this.network)this.network.sendResult(winner);
    this.onEnd({winner,training:false});
  }
  applyNetworkResult(winner) {
    if(this.finished||![-1,0,1].includes(winner))return;
    this.finished=true;this.onEnd({winner,training:false});
  }
  handleKnockout() {
    if(this.mode==="training")return;
    const a=this.fighters[0].hp<=0,b=this.fighters[1].hp<=0;
    if(!a&&!b)return;
    if(this.mode!=="teams"){this.finish(a&&b?-1:a?1:0);return;}
    const roundResult={winner:a&&b?-1:a?1:0};
    this.paused=true;if(this.network)this.network.sendRound(roundResult.winner);this.onRound(roundResult);
    if(a)this.side0Index++;
    if(b)this.side1Index++;
    if(this.side0Index>=this.teams[0].length||this.side1Index>=this.teams[1].length){this.paused=false;this.finish(this.side0Index>=this.teams[0].length?(this.side1Index>=this.teams[1].length?-1:1):0);return;}
    const winner=a&&!b?this.fighters[1]:b&&!a?this.fighters[0]:null,survivorId=winner?.character.id,survivorSide=winner?.side;
    this.fighters=[new Fighter(this.teams[0][this.side0Index],0,310),new Fighter(this.teams[1][this.side1Index],1,690)];
    if(winner){const survivor=this.fighters[survivorSide];survivor.hp=Math.min(survivor.maxHp,Math.max(1,winner.hp)+15);survivor.energy=winner.energy;survivor.character=fighterById(survivorId);}
    this.projectiles=[];this.ai=new FighterAI(this.difficulty);this.timer=110;this.paused=false;
  }
  pause(){this.paused=true;}
  resume(){this.paused=false;this.lastFrame=0;}
  restart() {
    this.side0Index=0;this.side1Index=0;this.timer=this.mode==="training"?Infinity:110;this.elapsed=0;this.finished=false;this.paused=false;this.projectiles=[];
    this.fighters=[new Fighter(this.teams[0][0],0,310),new Fighter(this.teams[1][0],1,690)];
    if(this.mode==="training"){this.fighters[1].character={...this.fighters[1].character,name:"訓練木樁",icon:"gps_fixed",color:"#c8ccd8",accent:"#f9d66b",hp:99999,speed:0,jump:0,power:0,guard:0,skills:[]};this.fighters[1].maxHp=99999;this.fighters[1].hp=99999;}
    this.ai=new FighterAI(this.difficulty);this.lastFrame=0;this.accumulator=0;
  }
  stop(){this.active=false;cancelAnimationFrame(this.raf);}
  render() {
    const c=this.ctx;c.save();if(this.shake>0)c.translate((Math.random()-.5)*8,(Math.random()-.5)*4);
    this.drawStage(c);this.drawHud(c);this.drawProjectiles(c);this.drawEffects(c);this.fighters.forEach(f=>this.drawFighter(c,f));c.restore();
  }
  drawStage(c) {
    const backdrop=c.createLinearGradient(0,0,0,H);
    backdrop.addColorStop(0,"#29253e");backdrop.addColorStop(.58,"#383047");backdrop.addColorStop(1,"#17172b");
    c.fillStyle=backdrop;c.fillRect(0,0,W,H);
    c.save();c.globalAlpha=.16;c.strokeStyle="#fffdf5";c.lineWidth=2;
    for(let angle=0;angle<Math.PI*2;angle+=Math.PI/24){c.beginPath();c.moveTo(500,235);c.lineTo(500+Math.cos(angle)*1200,235+Math.sin(angle)*1200);c.stroke();}
    c.restore();
    c.save();c.globalAlpha=.2;c.fillStyle="#101933";
    for(let y=10;y<H;y+=20)for(let x=10;x<W;x+=20)c.fillRect(x,y,2,2);
    c.restore();
    for(let i=0;i<12;i++){const x=i*93-18,h=92+(i*53)%110;c.fillStyle=i%2?"#17172b":"#20203a";c.fillRect(x,FLOOR-h,72,h);c.strokeStyle="#17142d";c.lineWidth=2;c.strokeRect(x,FLOOR-h,72,h);c.fillStyle="#ffd52d66";for(let j=0;j<4;j++)for(let k=0;k<Math.floor(h/27);k++)c.fillRect(x+12+j*14,FLOOR-h+12+k*22,4,8);}
    c.fillStyle="#17172b";c.fillRect(0,FLOOR,W,H-FLOOR);
    c.strokeStyle="#f9d66b2b";c.lineWidth=2;
    for(let i=0;i<20;i++){c.beginPath();c.moveTo(i*60,FLOOR);c.lineTo(i*60-160,H);c.stroke();}
    for(let i=0;i<20;i++){c.beginPath();c.moveTo(i*60+30,FLOOR);c.lineTo(i*60-130,H);c.stroke();}
    c.fillStyle="#ffd52d";c.fillRect(0,FLOOR,W,3);
    c.fillStyle="#fffdf5";c.globalAlpha=.28;c.fillRect(0,H-15,W,15);c.globalAlpha=1;
  }
  drawHud(c) {
    const [a,b]=this.fighters;
    this.drawHealth(c,55,34,385,a,true);this.drawHealth(c,560,34,385,b,false);
    c.fillStyle="#17172b";c.beginPath();c.roundRect(451,18,98,66,12);c.fill();
    c.fillStyle="#ffd52d";c.beginPath();c.roundRect(447,14,98,66,12);c.fill();
    c.strokeStyle="#17172b";c.lineWidth=3;c.stroke();
    c.textAlign="center";c.font="1000 27px 'Nunito Sans',sans-serif";c.fillStyle="#17172b";
    c.fillText(this.timer===Infinity?"∞":String(Math.ceil(this.timer)).padStart(3,"0"),496,47);
    c.font="900 9px 'Nunito Sans',sans-serif";c.fillText(this.mode==="training"?"練習中":this.mode==="teams"?`第 ${Math.min(this.side0Index,this.side1Index)+1} 回合`:"第 1 回合",496,65);
  }
  drawHealth(c,x,y,width,f,left) {
    const char=f.character,align=left?"left":"right",labelX=left?x:x+width;
    c.textAlign=align;c.lineJoin="round";c.lineWidth=4;c.strokeStyle="#17172b";c.font="1000 16px 'Nunito Sans',sans-serif";
    c.strokeText(char.name,labelX,y+19);c.fillStyle="#fffdf5";c.fillText(char.name,labelX,y+19);
    c.font="900 10px 'Nunito Sans',sans-serif";c.strokeText(`${Math.ceil(f.hp)} / ${f.maxHp}`,labelX,y+34);c.fillStyle="#ffd52d";c.fillText(`${Math.ceil(f.hp)} / ${f.maxHp}`,labelX,y+34);
    const bx=left?x:x+width-275,bw=275,hp=clamp(f.hp/f.maxHp,0,1),hpWidth=bw*hp;
    c.fillStyle="#fffdf5";c.fillRect(bx,y+40,bw,16);
    c.fillStyle=left?"#0879dc":"#ff5271";c.fillRect(left?bx:bx+bw-hpWidth,y+40,hpWidth,16);
    c.strokeStyle="#17172b";c.lineWidth=3;c.strokeRect(bx,y+40,bw,16);
    c.fillStyle="#fffdf5";c.fillRect(bx,y+61,bw,8);c.fillStyle="#ffd52d";c.fillRect(bx,y+61,bw*clamp(f.energy/100,0,1),8);
    c.lineWidth=2;c.strokeStyle="#17172b";c.strokeRect(bx,y+61,bw,8);
    for(let i=0;i<3;i++){const skill=char.skills[i];if(!skill)continue;const sw=60,sh=18,gap=7,sx=left?x+i*(sw+gap):x+width-sw-i*(sw+gap),sy=y+76;c.fillStyle="#17172b";c.beginPath();c.roundRect(sx+2,sy+3,sw,sh,5);c.fill();c.fillStyle=f.cooldowns[i]>0?"#c8c8d0":"#fffdf5";c.beginPath();c.roundRect(sx,sy,sw,sh,5);c.fill();c.strokeStyle="#17172b";c.lineWidth=2;c.stroke();c.textAlign="center";c.font="900 8px 'Nunito Sans',sans-serif";c.fillStyle="#17172b";c.fillText(skill.name,sx+sw/2,sy+12,sw-4);if(f.cooldowns[i]>0)c.fillText(f.cooldowns[i].toFixed(0),sx+sw/2,sy+29);}
    c.textAlign=align;c.fillStyle="#ffd52d";c.font="1000 21px 'Nunito Sans',sans-serif";c.lineWidth=5;c.strokeStyle="#17172b";
    if(f.combo>1){c.strokeText(`${f.combo} HIT`,labelX,y+126);c.fillText(`${f.combo} HIT`,labelX,y+126);}
    c.fillStyle="#fffdf5";c.font="900 10px 'Nunito Sans',sans-serif";c.lineWidth=3;c.strokeText(`傷害 ${Math.floor(f.totalDamage)}`,labelX,y+143);c.fillText(`傷害 ${Math.floor(f.totalDamage)}`,labelX,y+143);
  }
  drawFighter(c,f) {
    const sprite=f.character.spriteSheet?getSpriteImage(f.character.spriteSheet.src):null;
    const drawHeight=sprite?150:f.h,bob=f.grounded?Math.sin(this.elapsed*8+f.side)*2:0,top=f.y-drawHeight+bob,x=f.x;
    c.save();c.translate(x,0);c.scale(f.facing,1);c.globalAlpha=f.invulnerable>0&&Math.floor(this.elapsed*24)%2===0 ? .45 : 1;
    c.fillStyle="#0006";c.beginPath();c.ellipse(0,FLOOR+7,34,9,0,0,Math.PI*2);c.fill();
    if(f.guard||f.shield>0){c.strokeStyle=f.shield>0?f.character.accent:"#9ce8ff";c.lineWidth=3;c.globalAlpha=.7;c.beginPath();c.arc(0,top+drawHeight*.52,drawHeight*.44,-1.3,1.3);c.stroke();c.globalAlpha=1;}
    if(sprite)this.drawSpriteFighter(c,f,sprite,top,drawHeight);
    else {
      c.fillStyle="#242337";c.beginPath();c.roundRect(-17,top+74,15,30,7);c.roundRect(2,top+74,15,30,7);c.fill();
      c.fillStyle=f.character.color;c.beginPath();c.roundRect(-25,top+38,50,52,16);c.fill();
      c.fillStyle=f.character.accent;c.globalAlpha=.85;c.fillRect(-18,top+59,36,5);c.globalAlpha=1;
      c.fillStyle=f.character.color;c.beginPath();c.arc(0,top+24,26,0,Math.PI*2);c.fill();
      c.strokeStyle="#242337";c.lineWidth=2;c.stroke();
      c.fillStyle="#29283a";c.beginPath();c.roundRect(14,top+47,27,9,5);c.fill();
      if(f.attack&&f.attack.timer>=f.attack.activeStart&&f.attack.timer<=f.attack.activeEnd){c.globalAlpha=.35;c.fillStyle=f.character.accent;c.beginPath();c.ellipse(48,top+51,f.attack.range*.45,30,-.2,0,Math.PI*2);c.fill();c.globalAlpha=1;}
    }
    c.restore();
    if(f.stun>0){c.fillStyle="#f9d66b";c.beginPath();c.moveTo(x,top-24);c.lineTo(x,top-8);c.moveTo(x-8,top-16);c.lineTo(x+8,top-16);c.strokeStyle="#f9d66b";c.lineWidth=3;c.stroke();}
  }
  drawSpriteFighter(c,f,image,top,height) {
    const {columns,rows}=f.character.spriteSheet;
    let row,frame;
    if(f.guard||f.shield>0){row=4;frame=Math.floor(this.elapsed*5)%columns;}
    else if(f.attack){row=2;frame=Math.min(columns-1,Math.floor(f.attack.timer/Math.max(f.attack.duration,STEP)*columns));}
    else if(!f.grounded){row=3;frame=Math.min(columns-1,Math.floor(clamp((FLOOR-f.y)/120,0,.999)*columns));}
    else if(Math.abs(f.vx)>25){row=1;frame=Math.floor(this.elapsed*10)%columns;}
    else {row=0;frame=Math.floor(this.elapsed*3)%columns;}
    const frameWidth=image.naturalWidth/columns,frameHeight=image.naturalHeight/rows,width=height;
    c.drawImage(image,frame*frameWidth,row*frameHeight,frameWidth,frameHeight,-width/2,top,width,height);
  }
  drawProjectiles(c){for(const p of this.projectiles){c.save();c.shadowBlur=18;c.shadowColor=p.color;c.fillStyle=p.color;c.beginPath();c.arc(p.x,p.y,p.radius,0,Math.PI*2);c.fill();c.fillStyle="#fff";c.beginPath();c.arc(p.x-p.vx/Math.abs(p.vx)*4,p.y-4,4,0,Math.PI*2);c.fill();c.restore();}}
  drawEffects(c){for(const f of this.effects){const t=1-f.life/f.max;c.globalAlpha=Math.max(0,1-t);c.strokeStyle=f.color;c.lineWidth=3;c.beginPath();c.arc(f.x,f.y,12+t*55,0,Math.PI*2);c.stroke();if(f.type==="impact"){c.strokeStyle=f.color;c.beginPath();c.moveTo(f.x,f.y-18);c.lineTo(f.x,f.y+18);c.moveTo(f.x-18,f.y);c.lineTo(f.x+18,f.y);c.stroke();}c.globalAlpha=1;}}
}
