const DEFAULT_KEYS = {left:"a",right:"d",jump:"w",guard:"s",attack:"u",skill1:"j",skill2:"k",skill3:"l",pause:"escape"};
const LABELS = {left:"向左移動",right:"向右移動",jump:"跳躍",guard:"防禦",attack:"普通攻擊",skill1:"技能 J",skill2:"技能 K",skill3:"技能 L",pause:"暫停"};
const keyName = key => key === " " ? "space" : key.toLowerCase();
const prettyKey = key => key === "escape" ? "ESC" : key === "space" ? "SPACE" : key.length === 1 ? key.toUpperCase() : key.toUpperCase();

export class Controls {
  constructor() {
    try { this.bindings = {...DEFAULT_KEYS,...JSON.parse(localStorage.getItem("milk-brawl-keys") || "{}")}; }
    catch { this.bindings = {...DEFAULT_KEYS}; }
    this.held = new Set();
    this.pressed = new Set();
    this.touchHeld = new Set();
    this.capture = null;
    this.onPause = null;
    this.onChange = null;
    window.addEventListener("keydown", e => this.keyDown(e));
    window.addEventListener("keyup", e => this.keyUp(e));
    window.addEventListener("blur", () => {this.held.clear();this.pressed.clear();this.touchHeld.clear();});
  }
  keyDown(e) {
    const key = keyName(e.key);
    if (this.capture) {
      e.preventDefault();
      const {action,button} = this.capture;
      this.capture = null;
      if (key === "escape") {button.textContent = prettyKey(this.bindings[action]);this.onChange?.();return;}
      const conflict = Object.entries(this.bindings).find(([other,value]) => other !== action && value === key);
      if (conflict) {button.textContent = prettyKey(this.bindings[action]);this.onChange?.(`此按鍵已設定為「${LABELS[conflict[0]]}」`);return;}
      this.bindings[action] = key;
      this.save();
      button.textContent = prettyKey(key);
      this.onChange?.("按鍵已儲存");
      return;
    }
    if (Object.values(this.bindings).includes(key)) e.preventDefault();
    if (!this.held.has(key)) this.pressed.add(key);
    this.held.add(key);
    if (key === this.bindings.pause) this.onPause?.();
  }
  keyUp(e) {this.held.delete(keyName(e.key));}
  actionDown(action) {return this.held.has(this.bindings[action]) || this.touchHeld.has(action);}
  consume(action) {
    const key = this.bindings[action];
    if (this.pressed.has(key)) {this.pressed.delete(key);return true;}
    if (this.touchHeld.has(`${action}:pressed`)) {this.touchHeld.delete(`${action}:pressed`);return true;}
    return false;
  }
  touch(action,down) {
    if (down) {
      if (!this.touchHeld.has(action)) this.touchHeld.add(`${action}:pressed`);
      this.touchHeld.add(action);
    } else this.touchHeld.delete(action);
  }
  clearTouch() {this.touchHeld.clear();}
  clearPressed() {this.pressed.clear();for(const k of [...this.touchHeld])if(k.endsWith(":pressed"))this.touchHeld.delete(k);}
  save() {localStorage.setItem("milk-brawl-keys",JSON.stringify(this.bindings));}
  reset() {this.bindings={...DEFAULT_KEYS};this.save();}
  rows() {return Object.entries(LABELS).map(([action,label])=>({action,label,key:prettyKey(this.bindings[action])}));}
  beginCapture(action,button) {this.capture={action,button};button.textContent="按下按鍵…";}
}

export const defaultKeys = {...DEFAULT_KEYS};
