const express=require("express");
const session=require("express-session");
const Database=require("better-sqlite3");
const fs=require("fs");
const path=require("path");

const app=express();
const PORT=process.env.PORT||3000;
const dbDir=path.join(__dirname,"data");
fs.mkdirSync(dbDir,{recursive:true});
const db=new Database(path.join(dbDir,"emadnet.db"));
db.pragma("journal_mode=WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS products(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL,
 days INTEGER NOT NULL,
 gb INTEGER NOT NULL,
 price INTEGER NOT NULL,
 active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS coupons(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 code TEXT UNIQUE NOT NULL,
 percent INTEGER NOT NULL,
 active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS orders(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 product_id INTEGER,
 name TEXT,
 email TEXT,
 coupon TEXT,
 total INTEGER,
 status TEXT DEFAULT 'pending',
 vpn_link TEXT DEFAULT '',
 created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

if(db.prepare("SELECT COUNT(*) c FROM products").get().c===0){
 const s=db.prepare("INSERT INTO products(name,days,gb,price) VALUES(?,?,?,?)");
 s.run("EmadNet 1 ماهه",30,50,120000);
 s.run("EmadNet 3 ماهه",90,150,300000);
 s.run("EmadNet 6 ماهه",180,400,520000);
}

app.use(express.json());
app.use(express.urlencoded({extended:true}));
app.use(session({
 secret:process.env.SESSION_SECRET||"CHANGE_THIS_SECRET",
 resave:false,
 saveUninitialized:false,
 cookie:{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production"}
}));

const admin=(req,res,next)=>{
 if(!req.session.admin)return res.status(401).json({error:"دسترسی غیرمجاز"});
 next();
};

app.get("/",(req,res)=>res.sendFile(path.join(__dirname,"index.html")));
app.get("/admin",(req,res)=>res.sendFile(path.join(__dirname,"admin.html")));

app.get("/api/products",(req,res)=>{
 res.json(db.prepare("SELECT * FROM products WHERE active=1 ORDER BY id").all());
});

app.post("/api/order",(req,res)=>{
 const {product_id,name,email,coupon=""}=req.body;
 const p=db.prepare("SELECT * FROM products WHERE id=? AND active=1").get(product_id);
 if(!p)return res.status(404).json({error:"پلن پیدا نشد"});
 let total=p.price;
 const code=String(coupon).trim().toUpperCase();
 if(code){
  const c=db.prepare("SELECT * FROM coupons WHERE code=? AND active=1").get(code);
  if(c)total=Math.floor(total*(100-c.percent)/100);
 }
 const r=db.prepare(
  "INSERT INTO orders(product_id,name,email,coupon,total) VALUES(?,?,?,?,?)"
 ).run(p.id,name||"",email||"",code,total);
 res.json({ok:true,id:r.lastInsertRowid,total});
});

app.post("/api/login",(req,res)=>{
 const user=process.env.ADMIN_USER||"admin";
 const pass=process.env.ADMIN_PASSWORD||"change-me";
 if(req.body.user===user&&req.body.pass===pass){
  req.session.admin=true;
  return res.json({ok:true});
 }
 res.status(401).json({error:"نام کاربری یا رمز اشتباه است"});
});

app.post("/api/logout",(req,res)=>{
 req.session.destroy(()=>res.json({ok:true}));
});

app.get("/api/admin/data",admin,(req,res)=>{
 res.json({
  products:db.prepare("SELECT * FROM products ORDER BY id DESC").all(),
  coupons:db.prepare("SELECT * FROM coupons ORDER BY id DESC").all(),
  orders:db.prepare(`
   SELECT orders.*,products.name product
   FROM orders LEFT JOIN products ON products.id=orders.product_id
   ORDER BY orders.id DESC
  `).all()
 });
});

app.post("/api/admin/product",admin,(req,res)=>{
 const {name,days,gb,price}=req.body;
 if(!name||+days<=0||+gb<=0||+price<0)
  return res.status(400).json({error:"اطلاعات ناقص است"});
 const r=db.prepare("INSERT INTO products(name,days,gb,price) VALUES(?,?,?,?)")
  .run(name,+days,+gb,+price);
 res.json({ok:true,id:r.lastInsertRowid});
});

app.delete("/api/admin/product/:id",admin,(req,res)=>{
 db.prepare("UPDATE products SET active=0 WHERE id=?").run(req.params.id);
 res.json({ok:true});
});

app.post("/api/admin/coupon",admin,(req,res)=>{
 try{
  const code=String(req.body.code||"").trim().toUpperCase();
  const percent=Number(req.body.percent);
  if(!code||percent<1||percent>100)
   return res.status(400).json({error:"کد یا درصد نامعتبر است"});
  db.prepare("INSERT INTO coupons(code,percent) VALUES(?,?)").run(code,percent);
  res.json({ok:true});
 }catch(e){res.status(400).json({error:"این کد قبلاً وجود دارد"});}
});

app.delete("/api/admin/coupon/:id",admin,(req,res)=>{
 db.prepare("UPDATE coupons SET active=0 WHERE id=?").run(req.params.id);
 res.json({ok:true});
});

app.post("/api/admin/order/:id/link",admin,(req,res)=>{
 db.prepare("UPDATE orders SET vpn_link=?,status='delivered' WHERE id=?")
  .run(req.body.link||"",req.params.id);
 res.json({ok:true});
});

app.get("/api/admin/backup",admin,(req,res)=>{
 const backup={
  version:1,
  created_at:new Date().toISOString(),
  products:db.prepare("SELECT * FROM products").all(),
  coupons:db.prepare("SELECT * FROM coupons").all(),
  orders:db.prepare("SELECT * FROM orders").all()
 };
 res.setHeader("Content-Disposition",'attachment; filename="emadnet-backup.json"');
 res.json(backup);
});

app.post("/api/admin/restore",admin,(req,res)=>{
 const b=req.body;
 if(!b||!Array.isArray(b.products)||!Array.isArray(b.coupons)||!Array.isArray(b.orders))
  return res.status(400).json({error:"بکاپ نامعتبر است"});
 try{
  const tx=db.transaction(()=>{
   db.exec("DELETE FROM orders;DELETE FROM coupons;DELETE FROM products;");
   const p=db.prepare("INSERT INTO products(id,name,days,gb,price,active) VALUES(?,?,?,?,?,?)");
   b.products.forEach(x=>p.run(x.id,x.name,x.days,x.gb,x.price,x.active??1));
   const c=db.prepare("INSERT INTO coupons(id,code,percent,active) VALUES(?,?,?,?)");
   b.coupons.forEach(x=>c.run(x.id,x.code,x.percent,x.active??1));
   const o=db.prepare("INSERT INTO orders(id,product_id,name,email,coupon,total,status,vpn_link,created_at) VALUES(?,?,?,?,?,?,?,?,?)");
   b.orders.forEach(x=>o.run(x.id,x.product_id,x.name||"",x.email||"",x.coupon||"",x.total,x.status||"pending",x.vpn_link||"",x.created_at||new Date().toISOString()));
  });
  tx();
  res.json({ok:true});
 }catch(e){res.status(400).json({error:e.message});}
});

app.listen(PORT,()=>console.log("EmadNet Lite running on "+PORT));
