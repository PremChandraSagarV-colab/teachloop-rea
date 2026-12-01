const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const helmet = require('helmet');
const compression = require('compression');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'local-development-only-change-me';
let dbReady = false;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(compression());
app.use(express.json({ limit: '8mb' }));

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 70 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['student', 'teacher'], required: true },
  classCode: { type: String, default: 'ADLD-01' },
  createdAt: { type: Date, default: Date.now }
});
const sourceSchema = new mongoose.Schema({
  title: String, text: String, visibility: { type: String, enum: ['class', 'private'], default: 'class' },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, classCode: String, topics: [String], createdAt: { type: Date, default: Date.now }
});
const sessionSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, classCode: String,
  topic: String, explanation: String, score: Number, feedback: mongoose.Schema.Types.Mixed, createdAt: { type: Date, default: Date.now }
});
const requestSchema = new mongoose.Schema({ from: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, to: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, status: { type: String, enum: ['pending','accepted','declined'], default: 'pending' }, createdAt: { type: Date, default: Date.now } });
const messageSchema = new mongoose.Schema({ room: String, classCode: String, author: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, text: String, createdAt: { type: Date, default: Date.now } });
const User = mongoose.model('User', userSchema);
const Source = mongoose.model('Source', sourceSchema);
const Session = mongoose.model('Session', sessionSchema);
const ConnectRequest = mongoose.model('ConnectRequest', requestSchema);
const Message = mongoose.model('Message', messageSchema);

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Please sign in again.' }); }
}
function role(...roles) { return (req,res,next) => roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'This area is not available for your account.' }); }
function db(req,res,next) { if (!dbReady) return res.status(503).json({ error: 'Database not connected. Add MONGODB_URI to enable shared accounts and sync.' }); next(); }
function safeUser(u) { return { id: u._id, name: u.name, email: u.email, role: u.role, classCode: u.classCode }; }
function sign(u) { return { token: jwt.sign({ id: u._id, role: u.role, classCode: u.classCode }, JWT_SECRET, { expiresIn: '14d' }), user: safeUser(u) }; }

app.get('/api/health', (req,res) => res.json({ ok: true, database: dbReady ? 'connected' : 'not-configured' }));
app.post('/api/auth/register', db, async (req,res) => {
  try {
    const { name, email, password, role: accountRole, classCode } = req.body;
    if (!name || !email || !password || !['student','teacher'].includes(accountRole)) return res.status(400).json({ error: 'Name, email, password, and account type are required.' });
    if (password.length < 8) return res.status(400).json({ error: 'Use a password with at least 8 characters.' });
    if (accountRole === 'teacher' && (!process.env.TEACHER_INVITE_CODE || req.body.teacherInviteCode !== process.env.TEACHER_INVITE_CODE)) return res.status(403).json({ error: 'Teacher registration needs the invite code supplied by your school.' });
    const user = await User.create({ name, email, password: await bcrypt.hash(password, 12), role: accountRole, classCode: (classCode || 'ADLD-01').trim().toUpperCase() });
    res.status(201).json(sign(user));
  } catch(e) { res.status(e.code === 11000 ? 409 : 400).json({ error: e.code === 11000 ? 'That email already has an account.' : e.message }); }
});
app.post('/api/auth/login', db, async (req,res) => {
  const u = await User.findOne({ email: String(req.body.email || '').toLowerCase() });
  if (!u || !(await bcrypt.compare(req.body.password || '', u.password))) return res.status(401).json({ error: 'Email or password did not match.' });
  if (req.body.role && req.body.role !== u.role) return res.status(403).json({ error: 'Use the correct student or teacher sign-in.' });
  res.json(sign(u));
});
app.get('/api/me', auth, db, async (req,res) => { const u = await User.findById(req.user.id); if (!u) return res.status(404).json({error:'Account not found.'}); res.json({user:safeUser(u)}); });

app.get('/api/sources', auth, db, async (req,res) => {
  const query = req.user.role === 'teacher' ? { classCode:req.user.classCode } : { $or:[{ classCode:req.user.classCode, visibility:'class' },{ owner:req.user.id }] };
  const items = await Source.find(query).sort({createdAt:-1}).lean();
  res.json(items.map(x => ({id:x._id,title:x.title,text:x.text,visibility:x.visibility,topics:x.topics,createdAt:x.createdAt})));
});
app.post('/api/sources', auth, db, async (req,res) => {
  const {title,text,visibility='class'}=req.body;
  if (!title || !text) return res.status(400).json({error:'Add a title and document text first.'});
  const actualVisibility = req.user.role==='teacher' ? 'class' : visibility;
  const s=await Source.create({title:String(title).slice(0,160),text:String(text).slice(0,500000),visibility:actualVisibility,owner:req.user.id,classCode:req.user.classCode,topics:Array.isArray(req.body.topics)?req.body.topics.slice(0,100):[]});
  res.status(201).json({id:s._id,title:s.title,text:s.text,visibility:s.visibility,topics:s.topics,createdAt:s.createdAt});
});
app.delete('/api/sources/:id', auth, db, async (req,res) => { const s=await Source.findOne({_id:req.params.id,owner:req.user.id}); if(!s) return res.status(404).json({error:'Only the uploader can remove this source.'}); await s.deleteOne(); res.json({ok:true}); });

app.post('/api/sessions', auth, role('student'), db, async (req,res) => {
  const s=await Session.create({student:req.user.id,classCode:req.user.classCode,topic:String(req.body.topic||'').slice(0,180),explanation:String(req.body.explanation||'').slice(0,12000),score:Number(req.body.score)||0,feedback:req.body.feedback||{}});
  res.status(201).json({id:s._id,createdAt:s.createdAt});
});
app.get('/api/progress', auth, role('teacher'), db, async (req,res) => {
  const users=await User.find({classCode:req.user.classCode,role:'student'}).select('name email').lean();
  const sessions=await Session.find({classCode:req.user.classCode}).sort({createdAt:-1}).lean();
  res.json(users.map(u=>{const own=sessions.filter(s=>String(s.student)===String(u._id));return {id:u._id,name:u.name,sessions:own.length,average:own.length?Math.round(own.reduce((a,x)=>a+(x.score||0),0)/own.length):0,latest:own.slice(0,8).map(s=>({topic:s.topic,score:s.score,feedback:s.feedback,createdAt:s.createdAt}))};}));
});
app.get('/api/peers', auth, role('student'), db, async (req,res) => {
  const ids=await ConnectRequest.find({$or:[{from:req.user.id},{to:req.user.id}]}).lean();
  const hidden=ids.map(x=>String(x.from)===String(req.user.id)?String(x.to):String(x.from));
  const peers=await User.find({classCode:req.user.classCode,role:'student',_id:{$ne:req.user.id}}).select('name').lean();
  const sessions=await Session.find({classCode:req.user.classCode}).sort({createdAt:-1}).lean();
  const myReq=ids.filter(x=>String(x.from)===String(req.user.id));
  res.json(peers.map(p=>{const ps=sessions.filter(s=>String(s.student)===String(p._id)); const avg=ps.length?Math.round(ps.reduce((a,s)=>a+(s.score||0),0)/ps.length):0; return {id:p._id,name:p.name,average:avg,sharedTopics:[...new Set(ps.filter(s=>(s.score||0)>=90).map(s=>s.topic))],status:myReq.find(r=>String(r.to)===String(p._id))?.status||null,requestId:myReq.find(r=>String(r.to)===String(p._id))?._id};}));
});
app.post('/api/peers/:id/request', auth, role('student'), db, async (req,res) => { if(String(req.user.id)===req.params.id)return res.status(400).json({error:'Choose a classmate.'}); const target=await User.findOne({_id:req.params.id,classCode:req.user.classCode,role:'student'});if(!target)return res.status(404).json({error:'Classmate not found.'});const r=await ConnectRequest.findOneAndUpdate({from:req.user.id,to:target._id},{status:'pending'},{upsert:true,new:true,setDefaultsOnInsert:true});res.json({id:r._id,status:r.status}); });
app.get('/api/peers/requests', auth, role('student'), db, async (req,res) => { const rows=await ConnectRequest.find({to:req.user.id,status:'pending'}).populate('from','name').lean();res.json(rows.map(x=>({id:x._id,from:x.from?{id:x.from._id,name:x.from.name}:null}))); });
app.post('/api/peers/requests/:id', auth, role('student'), db, async (req,res) => { const status=req.body.status==='accepted'?'accepted':'declined';const r=await ConnectRequest.findOneAndUpdate({_id:req.params.id,to:req.user.id,status:'pending'},{status},{new:true});if(!r)return res.status(404).json({error:'Request not found.'});res.json({status:r.status}); });

app.get('/api/rooms/:room/messages', auth, db, async (req,res)=>{const room=String(req.params.room).slice(0,80);const rows=await Message.find({room,classCode:req.user.classCode}).sort({createdAt:1}).limit(150).populate('author','name role').lean();res.json(rows.map(x=>({id:x._id,text:x.text,createdAt:x.createdAt,author:x.author?{name:x.author.name,role:x.author.role}:{name:'Member'} })));});
app.post('/api/rooms/:room/messages', auth, db, async (req,res)=>{const text=String(req.body.text||'').trim().slice(0,4000);if(!text)return res.status(400).json({error:'Write a message first.'});const m=await Message.create({room:String(req.params.room).slice(0,80),classCode:req.user.classCode,author:req.user.id,text});res.status(201).json({id:m._id,text:m.text,author:req.user.name,createdAt:m.createdAt});});

app.get('/api/*', (req,res)=>res.status(404).json({error:'API route not found.'}));
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'index.html')));

if (process.env.MONGODB_URI) mongoose.connect(process.env.MONGODB_URI,{maxPoolSize:15,serverSelectionTimeoutMS:10000}).then(()=>{dbReady=true;console.log('MongoDB connected');}).catch(e=>console.error('MongoDB connection failed:',e.message));
app.listen(PORT,'0.0.0.0',()=>console.log(`TeachLoop running on ${PORT}`));
