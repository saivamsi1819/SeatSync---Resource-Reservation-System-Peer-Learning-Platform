const db = require('../../config/db');
const { AppError } = require('../../lib/errors');
const { logAudit } = require('../../services/auditService');

const LISTING_SELECT = `
  SELECT l.listing_id, l.teacher_id, l.skill_id, l.title, l.description, l.format, l.difficulty, l.start_time, l.end_time,
        l.max_participants, l.status, l.created_at, l.updated_at, sk.name AS skill_name,
        sk.category AS skill_category, u.full_name AS teacher_name, u.roll_number AS teacher_roll_number,
        (SELECT count(*)::int FROM learning_requests q WHERE q.listing_id=l.listing_id AND q.status='pending') AS pending_requests,
        (SELECT count(*)::int FROM learning_requests q WHERE q.listing_id=l.listing_id AND q.status='accepted') AS registered_count,
        (SELECT count(*)::int FROM learning_sessions s WHERE s.listing_id=l.listing_id AND s.status='scheduled') AS scheduled_sessions
 FROM learning_listings l JOIN skills sk ON sk.skill_id=l.skill_id JOIN users u ON u.user_id=l.teacher_id`;

function listing(row) { return {
  listingId: Number(row.listing_id), teacherId: Number(row.teacher_id), skillId: Number(row.skill_id),
  title: row.title, description: row.description, format: row.format, difficulty: row.difficulty,
  maxParticipants: row.max_participants, startTime: row.start_time, endTime: row.end_time, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at,
  skill: { name: row.skill_name, category: row.skill_category },
  teacher: { name: row.teacher_name, rollNumber: row.teacher_roll_number },
  pendingRequests: row.pending_requests, registeredCount: row.registered_count, scheduledSessions: row.scheduled_sessions,
}; }

function session(row) { return {
  sessionId: Number(row.session_id), listingId: Number(row.listing_id), title: row.title,
  format: row.format, maxParticipants: row.max_participants, teacherId: Number(row.teacher_id),
  teacherName: row.teacher_name, startTime: row.start_time, endTime: row.end_time, status: row.status,
  roomName: row.room_name, roomCode: row.room_code, enrolledLearners: row.enrolled_learners,
}; }

async function notify(client, userId, type, title, body, link) {
  await client.query('INSERT INTO notifications (user_id, type, title, body, link) VALUES ($1,$2,$3,$4,$5)', [userId, type, title, body, link || null]);
}

async function listSkills() {
  const result = await db.query('SELECT skill_id, name, category FROM skills ORDER BY category, name');
  return result.rows.map((r) => ({ skillId: Number(r.skill_id), name: r.name, category: r.category }));
}

async function listListings({ search, skillId, mine, userId } = {}) {
  const params = []; let sql = `${LISTING_SELECT} WHERE l.status = 'published'`;
  if (mine) { params.push(userId); sql = `${LISTING_SELECT} WHERE l.teacher_id = $${params.length}`; }
  if (skillId) { params.push(skillId); sql += ` AND l.skill_id = $${params.length}`; }
  if (search) { params.push(search.trim()); sql += ` AND l.search_vector @@ plainto_tsquery('english', $${params.length})`; }
  sql += ' ORDER BY l.created_at DESC';
  const result = await db.query(sql, params); return result.rows.map(listing);
}

async function createListing(userId, input) {
  const start = new Date(input.startTime); const end = new Date(input.endTime);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start || start <= new Date()) throw new AppError(400, 'INVALID_WINDOW', 'Choose a future library session with an end after its start.');
  const result = await db.withTransaction(async (client) => {
    const skill = await client.query('SELECT skill_id FROM skills WHERE skill_id=$1', [input.skillId]);
    if (!skill.rowCount) throw new AppError(404, 'SKILL_NOT_FOUND', 'Choose a valid skill.');
    const inserted = await client.query(`INSERT INTO learning_listings (teacher_id,skill_id,title,description,format,difficulty,max_participants,start_time,end_time)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING listing_id`, [userId,input.skillId,input.title,input.description,input.format,input.difficulty,input.maxParticipants,start,end]);
    const id = Number(inserted.rows[0].listing_id);
    await logAudit(client, { actorId:userId, entityType:'listing', entityId:id, action:'CREATED', details:{skillId:input.skillId} });
    return id;
  });
  return getListing(result);
}

async function getListing(listingId) {
  const result = await db.query(`${LISTING_SELECT} WHERE l.listing_id=$1`, [listingId]);
  if (!result.rowCount) throw new AppError(404, 'LISTING_NOT_FOUND', 'Learning listing not found.');
  return listing(result.rows[0]);
}

async function createRequest(userId, listingId, message) {
  return db.withTransaction(async (client) => {
    const target = await client.query('SELECT teacher_id,title,status FROM learning_listings WHERE listing_id=$1 FOR UPDATE', [listingId]);
    if (!target.rowCount) throw new AppError(404, 'LISTING_NOT_FOUND', 'Learning listing not found.');
    if (Number(target.rows[0].teacher_id) === Number(userId)) throw new AppError(400, 'OWN_LISTING', 'You cannot request your own listing.');
    if (target.rows[0].status !== 'published') throw new AppError(400, 'LISTING_CLOSED', 'This listing is not accepting requests.');
    let inserted;
    try { inserted = await client.query('INSERT INTO learning_requests (listing_id,learner_id,message) VALUES ($1,$2,$3) RETURNING request_id', [listingId,userId,message || null]); }
    catch (err) { if (err.code === '23505') throw new AppError(409, 'REQUEST_EXISTS', 'You already have an active request for this listing.'); throw err; }
    const id = Number(inserted.rows[0].request_id);
    await logAudit(client,{actorId:userId,entityType:'learning_request',entityId:id,action:'SUBMITTED',details:{listingId}});
    await notify(client,target.rows[0].teacher_id,'request_received','New learning request',`A student requested “${target.rows[0].title}”.`,`/app/learning/mine`);
    return id;
  });
}

async function registerForListing(userId, listingId) {
  return db.withTransaction(async (client) => {
    const target = await client.query('SELECT listing_id, teacher_id, title, status FROM learning_listings WHERE listing_id=$1 FOR UPDATE', [listingId]);
    if (!target.rowCount) throw new AppError(404, 'LISTING_NOT_FOUND', 'Learning event not found.');
    const event = target.rows[0];
    if (Number(event.teacher_id) === Number(userId)) throw new AppError(400, 'OWN_LISTING', 'You cannot register for your own learning event.');
    try {
      const inserted = await client.query("INSERT INTO learning_requests (listing_id, learner_id, status) VALUES ($1,$2,'accepted') RETURNING request_id", [listingId, userId]);
      await logAudit(client,{actorId:userId,entityType:'learning_registration',entityId:Number(inserted.rows[0].request_id),action:'REGISTERED',details:{listingId}});
      return Number(inserted.rows[0].request_id);
    } catch (err) {
      if (err.code === '23505') throw new AppError(409, 'ALREADY_REGISTERED', 'You are already registered for this learning event.');
      if (err.code === '23514') throw new AppError(409, 'LEARNING_EVENT_FULL', 'This library learning event is full.');
      throw err;
    }
  });
}

async function unregisterFromListing(userId, listingId) {
  return db.withTransaction(async (client) => {
    const result = await client.query(`SELECT request_id, status FROM learning_requests WHERE listing_id=$1 AND learner_id=$2 FOR UPDATE`, [listingId, userId]);
    if (!result.rowCount || result.rows[0].status !== 'accepted') throw new AppError(404, 'REGISTRATION_NOT_FOUND', 'You do not have an active registration for this learning event.');
    await client.query("UPDATE learning_requests SET status='withdrawn' WHERE request_id=$1", [result.rows[0].request_id]);
    await logAudit(client,{actorId:userId,entityType:'learning_registration',entityId:Number(result.rows[0].request_id),action:'UNREGISTERED',details:{listingId}});
  });
}

async function cancelListing(userId, listingId) {
  return db.withTransaction(async (client) => {
    const result = await client.query('SELECT teacher_id,status FROM learning_listings WHERE listing_id=$1 FOR UPDATE', [listingId]);
    if (!result.rowCount) throw new AppError(404,'LISTING_NOT_FOUND','Learning event not found.');
    if (Number(result.rows[0].teacher_id) !== Number(userId)) throw new AppError(403,'FORBIDDEN','Only the host can cancel this learning event.');
    if (result.rows[0].status === 'closed') throw new AppError(400,'ALREADY_CANCELLED','This learning event is already cancelled.');
    await client.query("UPDATE learning_listings SET status='closed' WHERE listing_id=$1", [listingId]);
    await logAudit(client,{actorId:userId,entityType:'listing',entityId:Number(listingId),action:'CANCELLED',details:{}});
  });
}

async function listRequests(userId, received=false) {
  const sql = `SELECT q.request_id,q.listing_id,q.learner_id,q.message,q.status,q.created_at,l.title,l.max_participants,
    u.full_name AS learner_name,u.roll_number AS learner_roll_number,
    EXISTS(SELECT 1 FROM session_participants p WHERE p.request_id=q.request_id) AS enrolled
    FROM learning_requests q JOIN learning_listings l ON l.listing_id=q.listing_id JOIN users u ON u.user_id=q.learner_id
    WHERE ${received ? 'l.teacher_id' : 'q.learner_id'}=$1 ORDER BY q.created_at DESC`;
  const result=await db.query(sql,[userId]); return result.rows.map(r=>({requestId:Number(r.request_id),listingId:Number(r.listing_id),learnerId:Number(r.learner_id),message:r.message,status:r.status,createdAt:r.created_at,title:r.title,maxParticipants:r.max_participants,learner:{name:r.learner_name,rollNumber:r.learner_roll_number},enrolled:r.enrolled}));
}

async function decideRequest(teacherId, requestId, decision) {
  return db.withTransaction(async (client) => {
    const found=await client.query(`SELECT q.request_id,q.listing_id,q.learner_id,q.status,l.teacher_id,l.title
      FROM learning_requests q JOIN learning_listings l ON l.listing_id=q.listing_id WHERE q.request_id=$1 FOR UPDATE`,[requestId]);
    if(!found.rowCount) throw new AppError(404,'REQUEST_NOT_FOUND','Learning request not found.'); const r=found.rows[0];
    if(Number(r.teacher_id)!==Number(teacherId)) throw new AppError(403,'FORBIDDEN','Only the listing teacher can decide requests.');
    if(r.status!=='pending') throw new AppError(400,'REQUEST_DECIDED','This request has already been decided.');
    await client.query('UPDATE learning_requests SET status=$2 WHERE request_id=$1',[requestId,decision]);
    await logAudit(client,{actorId:teacherId,entityType:'learning_request',entityId:Number(requestId),action:decision.toUpperCase(),details:{listingId:Number(r.listing_id)}});
    await notify(client,r.learner_id,decision==='accepted'?'request_accepted':'request_rejected',decision==='accepted'?'Request accepted':'Request update',`Your request for “${r.title}” was ${decision}.`,`/app/learning/mine`);
  });
}

async function createSession(teacherId, listingId, input) {
  const start=new Date(input.startTime), end=new Date(input.endTime);
  if(Number.isNaN(start.getTime())||Number.isNaN(end.getTime())||end<=start||start<=new Date()) throw new AppError(400,'INVALID_WINDOW','Choose a future session window with an end after its start.');
  const id=await db.withTransaction(async(client)=>{
    const target=await client.query('SELECT listing_id,title,teacher_id FROM learning_listings WHERE listing_id=$1 FOR UPDATE',[listingId]);
    if(!target.rowCount) throw new AppError(404,'LISTING_NOT_FOUND','Learning listing not found.');
    if(Number(target.rows[0].teacher_id)!==Number(teacherId)) throw new AppError(403,'FORBIDDEN','Only the listing teacher can schedule a session.');
    const inserted=await client.query('INSERT INTO learning_sessions (listing_id,reservation_id,start_time,end_time) VALUES($1,$2,$3,$4) RETURNING session_id',[listingId,input.reservationId||null,start,end]);
    const sessionId=Number(inserted.rows[0].session_id);
    await logAudit(client,{actorId:teacherId,entityType:'learning_session',entityId:sessionId,action:'SCHEDULED',details:{listingId,startTime:start.toISOString(),reservationId:input.reservationId||null}});
    return sessionId;
  }); return getSession(id);
}

async function getSession(sessionId) { const r=await db.query('SELECT * FROM v_upcoming_sessions WHERE session_id=$1',[sessionId]); if(!r.rowCount) throw new AppError(404,'SESSION_NOT_FOUND','Session not found.'); return session(r.rows[0]); }
async function listSessions(userId) { const r=await db.query('SELECT * FROM v_upcoming_sessions ORDER BY start_time'); return r.rows.map(session); }
async function listMySessions(userId) { const r=await db.query(`SELECT DISTINCT v.* FROM v_upcoming_sessions v LEFT JOIN session_participants p ON p.session_id=v.session_id WHERE v.teacher_id=$1 OR p.learner_id=$1 ORDER BY v.start_time`,[userId]); return r.rows.map(session); }

async function enrollRequest(teacherId, requestId) {
  return db.withTransaction(async(client)=>{
    const q=await client.query(`SELECT q.request_id,q.listing_id,q.learner_id,q.status,l.teacher_id,l.max_participants,l.title
      FROM learning_requests q JOIN learning_listings l ON l.listing_id=q.listing_id WHERE q.request_id=$1 FOR UPDATE`,[requestId]);
    if(!q.rowCount) throw new AppError(404,'REQUEST_NOT_FOUND','Learning request not found.'); const r=q.rows[0];
    if(Number(r.teacher_id)!==Number(teacherId)) throw new AppError(403,'FORBIDDEN','Only the listing teacher can enrol learners.');
    if(r.status!=='accepted') throw new AppError(400,'REQUEST_NOT_ACCEPTED','Accept the request before enrolling the learner.');
    const s=await client.query(`SELECT session_id FROM learning_sessions WHERE listing_id=$1 AND status='scheduled' AND start_time>NOW() ORDER BY start_time LIMIT 1 FOR UPDATE`,[r.listing_id]);
    if(!s.rowCount) throw new AppError(400,'SESSION_REQUIRED','Schedule a future session before enrolling learners.'); const sessionId=Number(s.rows[0].session_id);
    const lockedParticipants=await client.query(`SELECT learner_id FROM session_participants WHERE session_id=$1 AND attendance_status='registered' FOR UPDATE`,[sessionId]);
    const enrolledCount=lockedParticipants.rowCount;
    if(enrolledCount >= r.max_participants) {
      const pos=await client.query(`SELECT COALESCE(MAX(position),0)+1 AS value FROM session_waitlist WHERE session_id=$1 AND status='waiting' FOR UPDATE`,[sessionId]);
      await client.query('INSERT INTO session_waitlist(session_id,learner_id,position) VALUES($1,$2,$3) ON CONFLICT(session_id,learner_id) DO UPDATE SET status=\'waiting\'',[sessionId,r.learner_id,pos.rows[0].value]);
      await notify(client,r.learner_id,'waitlist_promoted','Added to waitlist',`The next session for “${r.title}” is full; you are on the waitlist.`,`/app/learning/mine`);
      return { sessionId, waitlisted:true };
    }
    await client.query('INSERT INTO session_participants(session_id,learner_id,request_id,listing_id) VALUES($1,$2,$3,$4)',[sessionId,r.learner_id,requestId,r.listing_id]);
    await logAudit(client,{actorId:teacherId,entityType:'learning_session',entityId:sessionId,action:'LEARNER_ENROLLED',details:{requestId:Number(requestId),learnerId:Number(r.learner_id)}});
    await notify(client,r.learner_id,'session_scheduled','You are enrolled',`You have a place in “${r.title}”.`,`/app/learning/mine`);
    return {sessionId,waitlisted:false};
  });
}

async function leaveSession(userId, sessionId) {
  return db.withTransaction(async (client) => {
    const participant = await client.query(`SELECT p.request_id, p.listing_id, l.title
      FROM session_participants p JOIN learning_sessions s ON s.session_id=p.session_id
      JOIN learning_listings l ON l.listing_id=p.listing_id
      WHERE p.session_id=$1 AND p.learner_id=$2 AND p.attendance_status='registered' FOR UPDATE`, [sessionId, userId]);
    if (!participant.rowCount) throw new AppError(404, 'ENROLMENT_NOT_FOUND', 'You do not have an active place in this session.');
    await client.query("UPDATE session_participants SET attendance_status='cancelled' WHERE session_id=$1 AND learner_id=$2", [sessionId, userId]);
    const waiting = await client.query(`SELECT w.waitlist_id,w.learner_id,q.request_id,q.listing_id
      FROM session_waitlist w JOIN learning_sessions s ON s.session_id=w.session_id
      JOIN learning_requests q ON q.learner_id=w.learner_id AND q.listing_id=s.listing_id AND q.status='accepted'
      WHERE w.session_id=$1 AND w.status='waiting' ORDER BY w.position FOR UPDATE OF w SKIP LOCKED LIMIT 1`, [sessionId]);
    let promoted = false;
    if (waiting.rowCount) {
      const w = waiting.rows[0];
      await client.query("UPDATE session_waitlist SET status='promoted' WHERE waitlist_id=$1", [w.waitlist_id]);
      await client.query('INSERT INTO session_participants(session_id,learner_id,request_id,listing_id) VALUES($1,$2,$3,$4)', [sessionId,w.learner_id,w.request_id,w.listing_id]);
      await notify(client,w.learner_id,'waitlist_promoted','A session place opened',`You have been promoted into “${participant.rows[0].title}”.`,'/app/learning/mine');
      promoted = true;
    }
    await logAudit(client,{actorId:userId,entityType:'learning_session',entityId:Number(sessionId),action:'LEARNER_WITHDREW',details:{promoted}});
    return { promoted };
  });
}

module.exports={listSkills,listListings,createListing,getListing,createRequest,registerForListing,unregisterFromListing,cancelListing,listRequests,decideRequest,createSession,listSessions,listMySessions,enrollRequest,leaveSession};
