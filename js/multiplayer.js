const playerIdKey="kai-brawl-player-id";
const ownedRoomPrefix="kai-brawl-owned-room-";
const newPlayerId=()=>{
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map(byte=>byte.toString(16).padStart(2,"0")).join("");
};
function getPlayerId() {
  try {
    let id=localStorage.getItem(playerIdKey);
    if(!/^[\da-f]{32}$/i.test(id||"")){id=newPlayerId();localStorage.setItem(playerIdKey,id);}
    return id;
  } catch {return newPlayerId();}
}

export class Multiplayer {
  constructor(onStatus=()=>{}) {
    this.onStatus=onStatus;this.playerId=getPlayerId();this.socket=null;this.side=null;this.code="";this.mode="duel";this.players=[];this.handlers=new Map();
    this.remoteInput={left:false,right:false,guard:false};this.remotePressed={jump:false,attack:false,skill:-1};this.remoteState=null;this.connected=false;
  }
  on(type,callback) {if(!this.handlers.has(type))this.handlers.set(type,new Set());this.handlers.get(type).add(callback);return()=>this.handlers.get(type)?.delete(callback);}
  emit(type,data){for(const callback of this.handlers.get(type)||[])callback(data);}
  connect() {
    if(this.socket?.readyState===WebSocket.OPEN)return Promise.resolve();
    if(this.socket?.readyState===WebSocket.CONNECTING)return this.connectPromise;
    const protocol=location.protocol==="https:"?"wss:":"ws:";
    const host=location.hostname?location.host:"localhost:8787";
    const url=`${protocol}//${host}/socket`;
    this.onStatus("正在連線即時對戰伺服器…");
    this.connectPromise=new Promise((resolve,reject)=>{
      const ws=new WebSocket(url);this.socket=ws;
      const timeout=setTimeout(()=>{if(ws.readyState!==WebSocket.OPEN){ws.close();reject(new Error("連線逾時，請確認遊戲伺服器已啟動。"));}},5000);
      ws.addEventListener("open",()=>{clearTimeout(timeout);this.connected=true;this.onStatus("伺服器連線成功。");resolve();});
      ws.addEventListener("message",e=>this.receive(e.data));
      ws.addEventListener("error",()=>{clearTimeout(timeout);this.onStatus("無法連線。請先啟動 node server.js，並確認網路可連線。");reject(new Error("無法連線至好友對戰伺服器。"));});
      ws.addEventListener("close",()=>{this.clearOwnedRoom();this.connected=false;this.remoteInput={left:false,right:false,guard:false};this.remotePressed={jump:false,attack:false,skill:-1};this.emit("disconnected");this.onStatus("連線已中斷。");});
    });
    return this.connectPromise;
  }
  send(type,payload={}) {
    if(!this.socket||this.socket.readyState!==WebSocket.OPEN)throw new Error("好友對戰伺服器尚未連線。");
    this.socket.send(JSON.stringify({type,...payload}));
  }
  async create(mode) {await this.connect();this.send("create",{mode});}
  async join(code) {
    if((this.side===0&&this.code===code)||this.isOwnRoom(code))throw new Error("不能加入自己建立的房間，請邀請另一位玩家。");
    await this.connect();this.send("join",{code});
  }
  setCharacters(characters){this.send("select",{characters});}
  ready(value){this.send("ready",{value});}
  start(){this.send("start");}
  restart(){this.send("restart");}
  setPaused(value){this.send("pause",{value});}
  sendInput(input){if(this.socket?.readyState===WebSocket.OPEN)this.send("input",{input});}
  sendState(state){if(this.socket?.readyState===WebSocket.OPEN)this.send("state",{state});}
  sendRound(winner){if(this.socket?.readyState===WebSocket.OPEN)this.send("round",{winner});}
  sendResult(winner){if(this.socket?.readyState===WebSocket.OPEN)this.send("result",{winner});}
  consumeRemoteInput(){const input={...this.remoteInput,...this.remotePressed};this.remotePressed={jump:false,attack:false,skill:-1};return input;}
  consumeState(){const state=this.remoteState;this.remoteState=null;return state;}
  leave(){this.clearOwnedRoom();if(this.socket?.readyState===WebSocket.OPEN)this.socket.close();this.side=null;this.code="";this.players=[];this.remoteState=null;}
  isOwnRoom(code) {
    try{return localStorage.getItem(`${ownedRoomPrefix}${code}`)===this.playerId;}
    catch {throw new Error("無法確認房間建立者，請允許瀏覽器儲存後重試。");}
  }
  clearOwnedRoom() {
    if(this.side!==0||!this.code)return;
    try {
      const key=`${ownedRoomPrefix}${this.code}`;
      if(localStorage.getItem(key)===this.playerId)localStorage.removeItem(key);
    } catch {this.onStatus("無法清除房間識別記錄。");}
  }
  receive(text) {
    let message;try{message=JSON.parse(text);}catch{return;}
    if(message.type==="room"){
      this.code=message.code;this.mode=message.mode;this.side=message.side;this.players=message.players;
      if(this.side===0)try{localStorage.setItem(`${ownedRoomPrefix}${this.code}`,this.playerId);}
      catch {this.onStatus("無法記錄房間建立者，無法防止同一瀏覽器自連。");}
      this.emit("room",message);
    }
    else if(message.type==="players"){this.players=message.players;this.emit("players",message);}
    else if(message.type==="input"){
      if(message.side!==this.side){
        this.remoteInput={left:!!message.input.left,right:!!message.input.right,guard:!!message.input.guard};
        this.remotePressed.jump ||= !!message.input.jump;this.remotePressed.attack ||= !!message.input.attack;
        if(message.input.skill>=0)this.remotePressed.skill=message.input.skill;
      }
      this.emit("input",message);
    }
    else if(message.type==="state"){
      if(message.side!==undefined&&message.side===this.side)return;
      this.remoteState=message.state&&typeof message.state==="object"?{...message.state,side:message.side}:null;
    }
    else if(message.type==="round")this.emit("round",message);
    else if(message.type==="result")this.emit("result",message);
    else if(message.type==="started")this.emit("started",message);
    else if(message.type==="restart")this.emit("restart",message);
    else if(message.type==="pause")this.emit("pause",message);
    else if(message.type==="error"){this.onStatus(message.message);this.emit("error",message);}
  }
}
