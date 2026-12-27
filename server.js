import {createServer} from "node:http";
import {createReadStream,existsSync,statSync} from "node:fs";
import {createHash,randomUUID} from "node:crypto";
import {extname,join,normalize,resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";

const root=resolve(fileURLToPath(new URL(".",import.meta.url)));
const port=Number(process.env.PORT)||8787;
const playerCookie="kai-brawl-player-id";
const mime={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".svg":"image/svg+xml",".png":"image/png"};
const rooms=new Map(),sockets=new Set();

function playerIdFromCookie(cookieHeader="") {
  for(const part of cookieHeader.split(";")) {
    const [name,...value]=part.trim().split("=");
    if(name===playerCookie) {
      const id=value.join("=");
      return /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(id)?id:null;
    }
  }
  return null;
}
function ensurePlayerCookie(req,res) {
  if(playerIdFromCookie(req.headers.cookie))return;
  res.setHeader("Set-Cookie",`${playerCookie}=${randomUUID()}; Path=/; HttpOnly; SameSite=Lax`);
}
function frame(text) {
  const data=Buffer.from(text),length=data.length;
  if(length<126){const out=Buffer.alloc(2+length);out[0]=0x81;out[1]=length;data.copy(out,2);return out;}
  if(length<65536){const out=Buffer.alloc(4+length);out[0]=0x81;out[1]=126;out.writeUInt16BE(length,2);data.copy(out,4);return out;}
  throw new Error("Message too large");
}
function send(peer,message) {if(!peer.closed)peer.socket.write(frame(JSON.stringify(message)));}
function sendError(peer,message){send(peer,{type:"error",message});}
function playersIn(room) {return room.players.map((p,side)=>({side,ready:p.ready,characters:p.characters,host:side===0}));}
function roomEvent(room) {for(let side=0;side<room.players.length;side++)send(room.players[side],{type:"players",players:playersIn(room)});}
function closePeer(peer) {
  if(peer.closed)return;peer.closed=true;sockets.delete(peer);
  if(peer.room){const room=peer.room;room.players=room.players.filter(p=>p!==peer);if(!room.players.length)rooms.delete(room.code);else {roomEvent(room);for(const p of room.players)sendError(p,"對手已離開房間。");}}
}
function handle(peer,message) {
  if(!message||typeof message.type!=="string")return;
  if(message.type==="create"){
    if(peer.room)return sendError(peer,"你已在其他房間中。");
    if(!peer.playerId)return sendError(peer,"無法辨識玩家，請重新載入遊戲後再試。");
    let code;do{code=String(Math.floor(100000+Math.random()*900000));}while(rooms.has(code));
    const room={code,mode:message.mode==="teams"?"teams":"duel",players:[],started:false,finished:false};room.players.push(peer);peer.room=room;peer.side=0;peer.ready=false;peer.characters=[];
    rooms.set(code,room);send(peer,{type:"room",code,mode:room.mode,side:0,players:playersIn(room)});return;
  }
  if(message.type==="join"){
    if(peer.room)return sendError(peer,"你已在房間中，不能重複加入。");
    if(!peer.playerId)return sendError(peer,"無法辨識玩家，請重新載入遊戲後再試。");
    const code=String(message.code||"");const room=rooms.get(code);
    if(!room)return sendError(peer,"找不到這個房間碼。");
    if(room.players.some(player=>player.playerId===peer.playerId))return sendError(peer,"不能加入自己建立的房間，請邀請另一位玩家。");
    if(room.players.length>=2)return sendError(peer,"這個房間已滿。");
    peer.room=room;peer.side=1;peer.ready=false;peer.characters=[];room.players.push(peer);
    send(peer,{type:"room",code,mode:room.mode,side:1,players:playersIn(room)});roomEvent(room);return;
  }
  const room=peer.room;if(!room)return sendError(peer,"請先建立或加入房間。");
  if(message.type==="select"){
    const limit=room.mode==="teams"?3:1;
    const values=Array.isArray(message.characters)?message.characters.filter(x=>typeof x==="string"&&/^[a-z]+$/.test(x)).slice(0,limit):[];
    if(values.length!==limit)return sendError(peer,`請選擇${limit}名角色。`);
    peer.characters=[...new Set(values)];if(peer.characters.length!==limit)return sendError(peer,"隊伍角色不可重複。");
    peer.ready=false;roomEvent(room);return;
  }
  if(message.type==="ready"){
    if(!peer.characters?.length)return sendError(peer,"請先選擇角色。");
    peer.ready=Boolean(message.value);roomEvent(room);return;
  }
  if(message.type==="start"){
    if(peer.side!==0)return sendError(peer,"只有房主可以開始對戰。");
    if(room.players.length!==2||!room.players.every(p=>p.ready))return sendError(peer,"需要兩位玩家都選好角色並準備。");
    const lineup=room.players.map(p=>p.characters);room.started=true;room.finished=false;for(const p of room.players)send(p,{type:"started",mode:room.mode,lineup});return;
  }
  if(message.type==="restart"){
    if(!room.started)return sendError(peer,"目前沒有進行中的對戰。");
    peer.restartReady=true;
    if(room.players.length===2&&room.players.every(p=>p.restartReady)){for(const p of room.players)p.restartReady=false;room.finished=false;for(const p of room.players)send(p,{type:"restart"});}
    else send(peer,{type:"error",message:"已提出重新開始，等待對手同意。"});
    return;
  }
  if(message.type==="pause"){
    if(room.started)for(const p of room.players)send(p,{type:"pause",side:peer.side,value:Boolean(message.value)});
    return;
  }
  if(message.type==="state"){
    if(!room.started||room.finished||peer.side===null||!message.state||typeof message.state!=="object")return;
    const opponent=room.players.find(p=>p!==peer);if(opponent)send(opponent,{type:"state",side:peer.side,state:message.state});
    return;
  }
  if(message.type==="round"){
    if(!room.started||room.finished||![-1,0,1].includes(message.winner))return;
    const opponent=room.players.find(p=>p!==peer);if(opponent)send(opponent,{type:"round",winner:message.winner});
    return;
  }
  if(message.type==="result"){
    if(!room.started||room.finished||![-1,0,1].includes(message.winner))return;
    room.finished=true;const opponent=room.players.find(p=>p!==peer);if(opponent)send(opponent,{type:"result",winner:message.winner});
    return;
  }
  if(message.type==="input"){
    if(!room.started||room.finished||!message.input||typeof message.input!=="object")return;
    const input={left:!!message.input.left,right:!!message.input.right,guard:!!message.input.guard,jump:!!message.input.jump,attack:!!message.input.attack,skill:Number.isInteger(message.input.skill)?Math.max(-1,Math.min(2,message.input.skill)):-1};
    for(const p of room.players)if(p!==peer)send(p,{type:"input",side:peer.side,input});
  }
}
function parseFrames(peer,chunk) {
  peer.buffer=Buffer.concat([peer.buffer,chunk]);
  while(peer.buffer.length>=2) {
    const first=peer.buffer[0],second=peer.buffer[1],opcode=first&15,masked=(second&128)!==0;let length=second&127,offset=2;
    if(length===126){if(peer.buffer.length<4)return;length=peer.buffer.readUInt16BE(2);offset=4;}
    else if(length===127){if(peer.buffer.length<10)return;const big=peer.buffer.readBigUInt64BE(2);if(big>65536n){closePeer(peer);return;}length=Number(big);offset=10;}
    if(length>65536){closePeer(peer);return;}
    const maskBytes=masked?4:0;if(peer.buffer.length<offset+maskBytes+length)return;
    const mask=masked?peer.buffer.subarray(offset,offset+4):null;offset+=maskBytes;
    const body=Buffer.from(peer.buffer.subarray(offset,offset+length));peer.buffer=peer.buffer.subarray(offset+length);
    if(mask)for(let i=0;i<body.length;i++)body[i]^=mask[i%4];
    if(opcode===8){peer.socket.end();closePeer(peer);return;}
    if(opcode===9){const pong=Buffer.from(body);peer.socket.write(Buffer.concat([Buffer.from([0x8a,pong.length]),pong]));continue;}
    if(opcode===1){try{handle(peer,JSON.parse(body.toString()));}catch{sendError(peer,"訊息格式錯誤。");}}
  }
}
const server=createServer((req,res)=>{
  const url=new URL(req.url,"http://localhost");
  let pathname=decodeURIComponent(url.pathname==="/"?"/index.html":url.pathname);
  const file=resolve(join(root,normalize(pathname)));
  if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403);res.end("Forbidden");return;}
  if(!existsSync(file)||!statSync(file).isFile()){res.writeHead(404,{"Content-Type":"text/plain; charset=utf-8"});res.end("Not found");return;}
  ensurePlayerCookie(req,res);
  res.writeHead(200,{"Content-Type":mime[extname(file)]||"application/octet-stream","Cache-Control":"no-cache","X-Content-Type-Options":"nosniff"});
  createReadStream(file).pipe(res);
});
server.on("upgrade",(req,socket)=>{
  if(new URL(req.url,"http://localhost").pathname!=="/socket"||!req.headers["sec-websocket-key"]){socket.destroy();return;}
  const accept=createHash("sha1").update(req.headers["sec-websocket-key"]+"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write(["HTTP/1.1 101 Switching Protocols","Upgrade: websocket","Connection: Upgrade",`Sec-WebSocket-Accept: ${accept}`,"",""].join("\r\n"));
  const peer={socket,buffer:Buffer.alloc(0),room:null,closed:false,side:null,ready:false,characters:[],playerId:playerIdFromCookie(req.headers.cookie)};sockets.add(peer);
  socket.on("data",chunk=>parseFrames(peer,chunk));socket.on("close",()=>closePeer(peer));socket.on("error",()=>closePeer(peer));
});
server.listen(port,"0.0.0.0",()=>console.log(`KAI BRAWL running at http://localhost:${port}`));
for(const signal of ["SIGINT","SIGTERM"])process.on(signal,()=>{for(const peer of sockets)peer.socket.destroy();server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),1000).unref();});
