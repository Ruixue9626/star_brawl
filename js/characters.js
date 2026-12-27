export const fighters = [
  {id:"milk",name:"楷",icon:"swords",role:"均衡型",color:"#e5f1ff",accent:"#73b4ed",hp:100,speed:225,jump:570,power:1,guard:.82,spriteSheet:{src:"./assets/teen-fighter.png",columns:4,rows:5},skills:[
    {name:"刪掉",kind:"melee",damage:9,cost:12,cooldown:1.6,range:105,knockback:280},
    {name:"認識",kind:"projectile",damage:11,cost:22,cooldown:4.2,speed:520,knockback:250},
    {name:"楷力全開",kind:"burst",damage:17,cost:38,cooldown:8,range:160,knockback:520}
  ]},
  {id:"strawberry",name:"奶楷",icon:"bolt",role:"高機動型",color:"#ff7295",accent:"#ffe090",hp:88,speed:285,jump:650,power:.9,guard:.95,spriteSheet:{src:"./assets/mascot-boy.png",columns:4,rows:5},skills:[
    {name:"莓果連踢",kind:"dash",damage:8,cost:12,cooldown:1.5,range:125,knockback:190},
    {name:"草莓飛鏢",kind:"projectile",damage:9,cost:18,cooldown:3.3,speed:650,knockback:180},
    {name:"甜心亂舞",kind:"burst",damage:14,cost:34,cooldown:7,range:175,knockback:390}
  ]},
  {id:"choco",name:"陳信宏",icon:"fitness_center",role:"高傷害型",color:"#1760a8",accent:"#f5c46f",hp:112,speed:180,jump:510,power:1.3,guard:1.05,spriteSheet:{src:"./assets/chen-xinhong.png",columns:4,rows:5},skills:[
    {name:"可可重拳",kind:"melee",damage:13,cost:15,cooldown:2.1,range:112,knockback:360},
    {name:"可可砲彈",kind:"projectile",damage:14,cost:25,cooldown:5,speed:420,knockback:320},
    {name:"熊熊震地",kind:"burst",damage:22,cost:42,cooldown:9,range:185,knockback:600}
  ]},
  {id:"yogurt",name:"女僕信宏",icon:"shield",role:"防禦型",color:"#252336",accent:"#f7e9ae",hp:125,speed:185,jump:500,power:.9,guard:.62,spriteSheet:{src:"./assets/maid-xinhong.png",columns:4,rows:5},skills:[
    {name:"盾牌衝鋒",kind:"dash",damage:8,cost:12,cooldown:1.8,range:115,knockback:230},
    {name:"優格護盾",kind:"shield",damage:0,cost:20,cooldown:5,duration:1.7},
    {name:"騎士裁決",kind:"burst",damage:17,cost:36,cooldown:8,range:175,knockback:480}
  ]},
  {id:"coffee",name:"咖啡忍者",icon:"auto_awesome",role:"遠距離型",color:"#c8a9ff",accent:"#80ebdf",hp:92,speed:230,jump:580,power:1,guard:.9,skills:[
    {name:"咖啡飛踢",kind:"melee",damage:8,cost:11,cooldown:1.5,range:105,knockback:220},
    {name:"濃縮光束",kind:"projectile",damage:13,cost:23,cooldown:4.5,speed:720,knockback:300},
    {name:"咖啡風暴",kind:"burst",damage:15,cost:35,cooldown:7.5,range:210,knockback:350}
  ]}
];

export const fighterById = id => fighters.find(f => f.id === id) || fighters[0];
