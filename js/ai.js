export class FighterAI {
  constructor(difficulty="normal") {
    this.difficulty=difficulty;
    this.think=0;
    this.lastAction=0;
    this.guardTime=0;
    this.jumpTime=0;
  }
  get reaction() {return this.difficulty==="easy" ? .36 : this.difficulty==="hard" ? .075 : .17;}
  decide(self,enemy,dt) {
    this.think-=dt;
    this.guardTime=Math.max(0,this.guardTime-dt);
    this.jumpTime=Math.max(0,this.jumpTime-dt);
    const dx=enemy.x-self.x, distance=Math.abs(dx), facing=Math.sign(dx)||1;
    const result={left:false,right:false,jump:false,guard:false,attack:false,skill:-1};
    if(this.think<=0) {
      this.think=this.reaction;
      const beingThreatened=enemy.attack && enemy.attack.timer<.18 && distance<145;
      const canDefend=this.difficulty!=="easy" && (beingThreatened || (this.difficulty==="hard" && distance<95 && Math.random()<.24));
      if(canDefend)this.guardTime=this.difficulty==="hard" ? .28 : .2;
      if(this.difficulty!=="easy" && (enemy.y<enemy.groundY-40 || (this.difficulty==="hard" && distance>230 && Math.random()<.18)))this.jumpTime=.24;
      this.lastAction=Math.random();
    }
    result.guard=this.guardTime>0 && self.grounded;
    result.jump=this.jumpTime>0;
    if(distance>92) {
      result[facing>0?"right":"left"]=true;
      if(distance>310 && self.grounded && this.difficulty!=="easy" && this.lastAction>.45)result.jump=true;
    } else if(!result.guard) {
      result.attack=true;
      if(this.difficulty==="easy" && distance<125 && this.lastAction>.94) {
        const ready=self.cooldowns.findIndex((v,i)=>v<=0 && self.energy>=self.character.skills[i].cost);
        if(ready>=0)result.skill=ready;
      } else if(this.difficulty==="hard" && distance<145) {
        const ready=self.cooldowns.findIndex((v,i)=>v<=0 && self.energy>=self.character.skills[i].cost);
        if(ready>=0 && (ready===2 || (ready===1 && distance>95) || this.lastAction>.65))result.skill=ready;
      } else if(this.difficulty==="normal" && distance<120 && this.lastAction>.91) {
        const ready=self.cooldowns.findIndex((v,i)=>v<=0 && self.energy>=self.character.skills[i].cost);
        if(ready>=0)result.skill=ready;
      }
    }
    return result;
  }
}
