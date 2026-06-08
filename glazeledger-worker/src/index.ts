interface D1Database {
	prepare(query: string): D1PreparedStatement;
	batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

interface D1PreparedStatement {
	bind(...values: unknown[]): D1PreparedStatement;
	first<T = unknown>(colName?: string): Promise<T | null>;
	all<T = unknown>(): Promise<D1Result<T>>;
	run<T = unknown>(): Promise<D1Result<T>>;
}

interface D1Result<T = unknown> {
	results?: T[];
	success: boolean;
	error?: string;
}

interface ExecutionContext {
	waitUntil(promise: Promise<unknown>): void;
}

interface Env {
	DB: D1Database;
	APP_ENV?: string;
	DEFAULT_FREE_CREDITS?: string;
	STRIPE_CHECKOUT_URL?: string;
	PAYPAL_CHECKOUT_URL?: string;
}

type User = {
	id: string;
	username: string;
};

type Session = {
	user: User;
	tokenHash: string;
	csrfToken: string;
};

type Recipe = {
	id: string;
	name: string;
	clay_body: string;
	materials_text: string;
	notes: string;
	created_at: string;
	updated_at: string;
};

type Firing = {
	id: string;
	kiln_name: string;
	firing_date: string;
	cone: string;
	atmosphere: string;
	schedule_notes: string;
	created_at: string;
	updated_at: string;
};

type ResultRecord = {
	id: string;
	title: string;
	recipe_id: string;
	firing_id: string;
	recipe_name: string;
	clay_body: string;
	kiln_name: string;
	firing_date: string;
	cone: string;
	atmosphere: string;
	application_thickness: string;
	result_rating: number;
	defect_tags: string;
	notes: string;
	is_public: number;
	public_slug: string | null;
	created_at: string;
	updated_at: string;
};

type FieldResult =
	| { ok: true; value: string }
	| { ok: false; message: string };

const encoder = new TextEncoder();
const SESSION_COOKIE = "gl_session";
const SESSION_DAYS = 7;
const PASSWORD_ITERATIONS = 150000;
const MAX_BODY_LENGTH = 12000;

export default {
	async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		const requestId = crypto.randomUUID();
		try {
			return await route(request, env, ctx, requestId);
		} catch (error) {
			log("error", "unhandled_exception", {
				requestId,
				error: error instanceof Error ? error.message : String(error),
			});
			return renderPage("Something went wrong", errorPanel("A server error occurred. Try again in a moment."), {
				status: 500,
			});
		}
	},
};

async function route(request: Request, env: Env, ctx: ExecutionContext, requestId: string): Promise<Response> {
	const url = new URL(request.url);
	const path = normalizePath(url.pathname);
	const method = request.method.toUpperCase();
	const session = await getSession(request, env);

	log("info", "request", { requestId, method, path, userId: session?.user.id ?? null });

	if (method === "GET" && path === "/health") {
		return json({ ok: true, service: "GlazeLedger" });
	}

	const publicMatch = path.match(/^\/p\/([a-zA-Z0-9_-]+)$/);
	if (method === "GET" && publicMatch) {
		return handlePublicCard(env, publicMatch[1]);
	}

	if (method === "GET" && path === "/") {
		return session ? redirect("/dashboard", request) : renderHome();
	}
	if (method === "GET" && path === "/login") return renderLogin();
	if (method === "GET" && path === "/register") return renderRegister();
	if (method === "POST" && path === "/register") return handleRegister(request, env, ctx);
	if (method === "POST" && path === "/login") return handleLogin(request, env, ctx);
	if (method === "POST" && path === "/logout") return handleLogout(request, env, session, ctx);

	if (!session) return redirect("/login", request);

	if (method === "GET" && path === "/dashboard") return handleDashboard(env, session);
	if (method === "GET" && path === "/recipes/new") return renderRecipeForm(session);
	if (method === "POST" && path === "/recipes") return handleCreateRecipe(request, env, session, ctx);
	if (method === "GET" && path === "/firings/new") return renderFiringForm(session);
	if (method === "POST" && path === "/firings") return handleCreateFiring(request, env, session, ctx);
	if (method === "GET" && path === "/results/new") return renderResultForm(env, session);
	if (method === "POST" && path === "/results") return handleCreateResult(request, env, session, ctx);
	if (method === "GET" && path === "/billing") return handleBilling(env, session);
	if (method === "GET" && path === "/export.csv") return handleCsvExport(env, session);

	const publishMatch = path.match(/^\/results\/([a-zA-Z0-9_-]+)\/publish$/);
	if (method === "POST" && publishMatch) return handlePublishResult(request, env, session, ctx, publishMatch[1]);

	const unpublishMatch = path.match(/^\/results\/([a-zA-Z0-9_-]+)\/unpublish$/);
	if (method === "POST" && unpublishMatch) return handleUnpublishResult(request, env, session, ctx, unpublishMatch[1]);

	const labelMatch = path.match(/^\/results\/([a-zA-Z0-9_-]+)\/labels$/);
	if (method === "POST" && labelMatch) return handleLabelExport(request, env, session, ctx, labelMatch[1], url.origin);

	return renderPage("Not found", errorPanel("That page does not exist."), { status: 404, session });
}

function normalizePath(path: string): string {
	if (path.length > 1 && path.endsWith("/")) return path.slice(0, -1);
	return path;
}

async function handleRegister(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
	const form = await safeFormData(request);
	const username = readText(form, "username", 3, 32);
	const password = readText(form, "password", 8, 128);
	if (!username.ok || !password.ok) {
		return renderRegister(firstError(username, password), 400);
	}
	if (!/^[a-zA-Z0-9_-]+$/.test(username.value)) {
		return renderRegister("Username may only contain letters, numbers, underscores, and dashes.", 400);
	}

	const now = new Date().toISOString();
	const userId = id("usr");
	const passwordRecord = await hashPassword(password.value);

	try {
		await env.DB.batch([
			env.DB.prepare(
				"INSERT INTO users (id, username, password_hash, password_salt, password_iterations, created_at) VALUES (?, ?, ?, ?, ?, ?)",
			).bind(userId, username.value, passwordRecord.hash, passwordRecord.salt, PASSWORD_ITERATIONS, now),
			env.DB.prepare("INSERT INTO credit_events (id, user_id, delta, reason, created_at) VALUES (?, ?, ?, ?, ?)").bind(
				id("cre"),
				userId,
				defaultCredits(env),
				"free_signup_credits",
				now,
			),
		]);
	} catch (error) {
		log("warn", "register_failed", { reason: String(error) });
		return renderRegister("That username is already taken.", 409);
	}

	const response = await createSessionResponse(env, userId, "/dashboard", request);
	ctx.waitUntil(audit(env, userId, "user_registered", "{}"));
	return response;
}

async function handleLogin(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
	const form = await safeFormData(request);
	const username = readText(form, "username", 3, 32);
	const password = readText(form, "password", 8, 128);
	if (!username.ok || !password.ok) return renderLogin("Invalid username or password.", 400);

	const user = await env.DB.prepare(
		"SELECT id, username, password_hash, password_salt, password_iterations FROM users WHERE username = ?",
	)
		.bind(username.value)
		.first<{ id: string; username: string; password_hash: string; password_salt: string; password_iterations: number }>();

	if (!user) return renderLogin("Invalid username or password.", 401);

	const candidate = await hashPassword(password.value, user.password_salt, user.password_iterations);
	if (!constantTimeEqual(candidate.hash, user.password_hash)) {
		return renderLogin("Invalid username or password.", 401);
	}

	const response = await createSessionResponse(env, user.id, "/dashboard", request);
	ctx.waitUntil(audit(env, user.id, "user_logged_in", "{}"));
	return response;
}

async function handleLogout(request: Request, env: Env, session: Session | null, ctx: ExecutionContext): Promise<Response> {
	if (session) {
		const form = await safeFormData(request);
		const csrf = requireCsrf(form, session);
		if (!csrf.ok) return renderPage("Logout failed", errorPanel(csrf.message), { status: 403, session });
		await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(session.tokenHash).run();
		ctx.waitUntil(audit(env, session.user.id, "user_logged_out", "{}"));
	}
	const response = redirect("/", request);
	response.headers.append("Set-Cookie", deleteCookie());
	return response;
}

async function handleDashboard(env: Env, session: Session): Promise<Response> {
	const [recipes, firings, results, balance] = await Promise.all([
		env.DB.prepare("SELECT * FROM recipes WHERE user_id = ? ORDER BY updated_at DESC LIMIT 6").bind(session.user.id).all<Recipe>(),
		env.DB.prepare("SELECT * FROM firings WHERE user_id = ? ORDER BY firing_date DESC, updated_at DESC LIMIT 6")
			.bind(session.user.id)
			.all<Firing>(),
		env.DB.prepare(
			`SELECT r.*, recipes.name AS recipe_name, recipes.clay_body, firings.kiln_name, firings.firing_date, firings.cone, firings.atmosphere
			 FROM results r
			 JOIN recipes ON recipes.id = r.recipe_id
			 JOIN firings ON firings.id = r.firing_id
			 WHERE r.user_id = ?
			 ORDER BY r.updated_at DESC
			 LIMIT 8`,
		)
			.bind(session.user.id)
			.all<ResultRecord>(),
		creditBalance(env, session.user.id),
	]);

	const body = `
		<section class="hero-grid">
			<div>
				<p class="eyebrow">Studio memory</p>
				<h1>Glaze tests that stay useful after the kiln cools.</h1>
				<p class="lede">Log recipes, firings, defects, and repeatable results. Public cards are opt-in, and private records stay private.</p>
				<div class="actions">
					<a class="button primary" href="/recipes/new">New recipe</a>
					<a class="button" href="/firings/new">New firing</a>
					<a class="button" href="/results/new">New result</a>
				</div>
			</div>
			<div class="metric-panel">
				<span class="metric-value">${balance}</span>
				<span class="metric-label">label/export credits</span>
				<a class="subtle-link" href="/billing">Manage credits</a>
			</div>
		</section>

		<section class="columns">
			${recordPanel("Recent recipes", recipes.results ?? [], recipeRow, "/recipes/new", "Add recipe")}
			${recordPanel("Recent firings", firings.results ?? [], firingRow, "/firings/new", "Add firing")}
		</section>

		<section class="panel">
			<div class="panel-head">
				<h2>Result cards</h2>
				<a class="button compact" href="/results/new">Add result</a>
			</div>
			${resultList(results.results ?? [], session)}
		</section>
	`;
	return renderPage("Dashboard", body, { session });
}

function renderHome(message = "", status = 200): Response {
	const body = `
		<section class="split-auth">
			<div class="auth-intro">
				<p class="eyebrow">GlazeLedger</p>
				<h1>Ceramic firing memory for test tiles, recipes, and repeatable surfaces.</h1>
				<p class="lede">Private-first records for glaze experiments. No OAuth, no social login, no safety certification claims.</p>
				<ul class="check-list">
					<li>Recipe, firing, and result records</li>
					<li>Credit-backed printable labels</li>
					<li>Opt-in public result cards</li>
				</ul>
			</div>
			<div class="auth-grid">
				${authForm("Create account", "/register", "Start logging", message)}
				${authForm("Sign in", "/login", "Open dashboard")}
			</div>
		</section>
	`;
	return renderPage("GlazeLedger", body, { status, hideNav: true });
}

function renderRegister(message = "", status = 200): Response {
	return renderPage("Create account", `<section class="narrow">${authForm("Create account", "/register", "Start logging", message)}</section>`, {
		status,
		hideNav: true,
	});
}

function renderLogin(message = "", status = 200): Response {
	return renderPage("Sign in", `<section class="narrow">${authForm("Sign in", "/login", "Open dashboard", message)}</section>`, {
		status,
		hideNav: true,
	});
}

function authForm(title: string, action: string, button: string, message = ""): string {
	return `
		<form class="panel auth-panel" method="post" action="${action}">
			<h2>${escapeHtml(title)}</h2>
			${message ? `<p class="error">${escapeHtml(message)}</p>` : ""}
			<label>Username
				<input name="username" autocomplete="username" pattern="[A-Za-z0-9_-]{3,32}" required minlength="3" maxlength="32">
			</label>
			<label>Password
				<input name="password" type="password" autocomplete="${action === "/register" ? "new-password" : "current-password"}" required minlength="8" maxlength="128">
			</label>
			<button class="button primary full" type="submit">${escapeHtml(button)}</button>
		</form>
	`;
}

function renderRecipeForm(session: Session, message = "", status = 200): Response {
	const body = `
		<section class="narrow">
			<form class="panel stack" method="post" action="/recipes">
				${csrfField(session)}
				<h1>New glaze recipe</h1>
				${message ? `<p class="error">${escapeHtml(message)}</p>` : ""}
				<label>Recipe name <input name="name" required maxlength="120" placeholder="Copper matte test 04"></label>
				<label>Clay body <input name="clay_body" maxlength="120" placeholder="Speckled buff stoneware"></label>
				<label>Material lines <textarea name="materials_text" rows="8" maxlength="4000" placeholder="Feldspar 40&#10;Silica 25&#10;Whiting 15"></textarea></label>
				<label>Private notes <textarea name="notes" rows="5" maxlength="2000" placeholder="Keep recipe private unless a result card is explicitly published."></textarea></label>
				<button class="button primary" type="submit">Save recipe</button>
			</form>
		</section>
	`;
	return renderPage("New recipe", body, { session, status });
}

async function handleCreateRecipe(request: Request, env: Env, session: Session, ctx: ExecutionContext): Promise<Response> {
	const form = await safeFormData(request);
	const csrf = requireCsrf(form, session);
	if (!csrf.ok) return renderRecipeForm(session, csrf.message, 403);
	const name = readText(form, "name", 1, 120);
	if (!name.ok) return renderRecipeForm(session, name.message, 400);
	const clayBody = optionalText(form, "clay_body", 120);
	const materials = optionalText(form, "materials_text", 4000);
	const notes = optionalText(form, "notes", 2000);
	const now = new Date().toISOString();

	await env.DB.prepare(
		"INSERT INTO recipes (id, user_id, name, clay_body, materials_text, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
	)
		.bind(id("rec"), session.user.id, name.value, clayBody, materials, notes, now, now)
		.run();
	ctx.waitUntil(audit(env, session.user.id, "recipe_created", "{}"));
	return redirect("/dashboard", request);
}

function renderFiringForm(session: Session, message = "", status = 200): Response {
	const today = new Date().toISOString().slice(0, 10);
	const body = `
		<section class="narrow">
			<form class="panel stack" method="post" action="/firings">
				${csrfField(session)}
				<h1>New firing run</h1>
				${message ? `<p class="error">${escapeHtml(message)}</p>` : ""}
				<label>Kiln name <input name="kiln_name" required maxlength="120" placeholder="Studio electric kiln"></label>
				<label>Firing date <input name="firing_date" type="date" required value="${today}"></label>
				<label>Cone <input name="cone" required maxlength="40" placeholder="Cone 6"></label>
				<label>Atmosphere <input name="atmosphere" maxlength="80" placeholder="Oxidation"></label>
				<label>Schedule notes <textarea name="schedule_notes" rows="6" maxlength="2400" placeholder="Ramp, holds, cooling, unusual observations."></textarea></label>
				<button class="button primary" type="submit">Save firing</button>
			</form>
		</section>
	`;
	return renderPage("New firing", body, { session, status });
}

async function handleCreateFiring(request: Request, env: Env, session: Session, ctx: ExecutionContext): Promise<Response> {
	const form = await safeFormData(request);
	const csrf = requireCsrf(form, session);
	if (!csrf.ok) return renderFiringForm(session, csrf.message, 403);
	const kiln = readText(form, "kiln_name", 1, 120);
	const date = readDate(form, "firing_date");
	const cone = readText(form, "cone", 1, 40);
	if (!kiln.ok || !date.ok || !cone.ok) return renderFiringForm(session, firstError(kiln, date, cone), 400);
	const atmosphere = optionalText(form, "atmosphere", 80);
	const schedule = optionalText(form, "schedule_notes", 2400);
	const now = new Date().toISOString();

	await env.DB.prepare(
		"INSERT INTO firings (id, user_id, kiln_name, firing_date, cone, atmosphere, schedule_notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
	)
		.bind(id("fir"), session.user.id, kiln.value, date.value, cone.value, atmosphere, schedule, now, now)
		.run();
	ctx.waitUntil(audit(env, session.user.id, "firing_created", "{}"));
	return redirect("/dashboard", request);
}

async function renderResultForm(env: Env, session: Session, message = "", status = 200): Promise<Response> {
	const [recipes, firings] = await Promise.all([
		env.DB.prepare("SELECT id, name FROM recipes WHERE user_id = ? ORDER BY name").bind(session.user.id).all<{ id: string; name: string }>(),
		env.DB.prepare("SELECT id, kiln_name, firing_date, cone FROM firings WHERE user_id = ? ORDER BY firing_date DESC")
			.bind(session.user.id)
			.all<{ id: string; kiln_name: string; firing_date: string; cone: string }>(),
	]);

	const recipeOptions = (recipes.results ?? []).map((r) => `<option value="${escapeAttr(r.id)}">${escapeHtml(r.name)}</option>`).join("");
	const firingOptions = (firings.results ?? [])
		.map((f) => `<option value="${escapeAttr(f.id)}">${escapeHtml(`${f.firing_date} - ${f.kiln_name} - ${f.cone}`)}</option>`)
		.join("");
	const missing = !recipeOptions || !firingOptions;

	const body = `
		<section class="narrow">
			<form class="panel stack" method="post" action="/results">
				${csrfField(session)}
				<h1>New test result</h1>
				${message ? `<p class="error">${escapeHtml(message)}</p>` : ""}
				${missing ? `<p class="notice">Create at least one recipe and one firing before logging a result.</p>` : ""}
				<label>Result title <input name="title" required maxlength="140" placeholder="Blue crawl on speckled buff"></label>
				<label>Recipe <select name="recipe_id" required>${recipeOptions}</select></label>
				<label>Firing <select name="firing_id" required>${firingOptions}</select></label>
				<label>Application thickness <input name="application_thickness" maxlength="80" placeholder="Two brushed coats"></label>
				<label>Rating
					<select name="result_rating" required>
						<option value="5">5 - repeat</option>
						<option value="4">4 - promising</option>
						<option value="3">3 - useful note</option>
						<option value="2">2 - weak</option>
						<option value="1">1 - failed</option>
					</select>
				</label>
				<label>Defect tags <input name="defect_tags" maxlength="160" placeholder="pinholes, crawling, running"></label>
				<label>Result notes <textarea name="notes" rows="6" maxlength="2400" placeholder="Observation only. Do not use this app as safety certification."></textarea></label>
				<button class="button primary" type="submit" ${missing ? "disabled" : ""}>Save result</button>
			</form>
		</section>
	`;
	return renderPage("New result", body, { session, status });
}

async function handleCreateResult(request: Request, env: Env, session: Session, ctx: ExecutionContext): Promise<Response> {
	const form = await safeFormData(request);
	const csrf = requireCsrf(form, session);
	if (!csrf.ok) return renderResultForm(env, session, csrf.message, 403);
	const title = readText(form, "title", 1, 140);
	const recipeId = readText(form, "recipe_id", 8, 80);
	const firingId = readText(form, "firing_id", 8, 80);
	const rating = readInteger(form, "result_rating", 1, 5);
	if (!title.ok || !recipeId.ok || !firingId.ok || !rating.ok) {
		return renderResultForm(env, session, firstError(title, recipeId, firingId, rating), 400);
	}

	const ownsRecipe = await env.DB.prepare("SELECT id FROM recipes WHERE id = ? AND user_id = ?")
		.bind(recipeId.value, session.user.id)
		.first<{ id: string }>();
	const ownsFiring = await env.DB.prepare("SELECT id FROM firings WHERE id = ? AND user_id = ?")
		.bind(firingId.value, session.user.id)
		.first<{ id: string }>();
	if (!ownsRecipe || !ownsFiring) return renderResultForm(env, session, "Select a valid recipe and firing.", 400);

	const now = new Date().toISOString();
	await env.DB.prepare(
		`INSERT INTO results
		 (id, user_id, recipe_id, firing_id, title, application_thickness, result_rating, defect_tags, notes, is_public, public_slug, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
	)
		.bind(
			id("res"),
			session.user.id,
			recipeId.value,
			firingId.value,
			title.value,
			optionalText(form, "application_thickness", 80),
			rating.value,
			optionalText(form, "defect_tags", 160),
			optionalText(form, "notes", 2400),
			now,
			now,
		)
		.run();
	ctx.waitUntil(audit(env, session.user.id, "result_created", "{}"));
	return redirect("/dashboard", request);
}

async function handlePublishResult(
	request: Request,
	env: Env,
	session: Session,
	ctx: ExecutionContext,
	resultId: string,
): Promise<Response> {
	const form = await safeFormData(request);
	const csrf = requireCsrf(form, session);
	if (!csrf.ok) return renderPage("Publish failed", errorPanel(csrf.message), { status: 403, session });

	const result = await env.DB.prepare("SELECT id, public_slug FROM results WHERE id = ? AND user_id = ?")
		.bind(resultId, session.user.id)
		.first<{ id: string; public_slug: string | null }>();
	if (!result) return renderPage("Not found", errorPanel("Result not found."), { status: 404, session });

	const slug = result.public_slug ?? id("card");
	await env.DB.prepare("UPDATE results SET is_public = 1, public_slug = ?, updated_at = ? WHERE id = ? AND user_id = ?")
		.bind(slug, new Date().toISOString(), resultId, session.user.id)
		.run();
	ctx.waitUntil(audit(env, session.user.id, "result_published", JSON.stringify({ resultId })));
	return redirect("/dashboard", request);
}

async function handleUnpublishResult(
	request: Request,
	env: Env,
	session: Session,
	ctx: ExecutionContext,
	resultId: string,
): Promise<Response> {
	const form = await safeFormData(request);
	const csrf = requireCsrf(form, session);
	if (!csrf.ok) return renderPage("Unpublish failed", errorPanel(csrf.message), { status: 403, session });
	await env.DB.prepare("UPDATE results SET is_public = 0, updated_at = ? WHERE id = ? AND user_id = ?")
		.bind(new Date().toISOString(), resultId, session.user.id)
		.run();
	ctx.waitUntil(audit(env, session.user.id, "result_unpublished", JSON.stringify({ resultId })));
	return redirect("/dashboard", request);
}

async function handleLabelExport(
	request: Request,
	env: Env,
	session: Session,
	ctx: ExecutionContext,
	resultId: string,
	origin: string,
): Promise<Response> {
	const form = await safeFormData(request);
	const csrf = requireCsrf(form, session);
	if (!csrf.ok) return renderPage("Label export failed", errorPanel(csrf.message), { status: 403, session });

	const balance = await creditBalance(env, session.user.id);
	if (balance < 1) {
		return renderPage("Credits needed", errorPanel("You need at least 1 credit to generate a printable label sheet."), {
			status: 402,
			session,
		});
	}

	const result = await getResult(env, resultId, session.user.id);
	if (!result) return renderPage("Not found", errorPanel("Result not found."), { status: 404, session });

	await env.DB.prepare("INSERT INTO credit_events (id, user_id, delta, reason, created_at) VALUES (?, ?, -1, ?, ?)")
		.bind(id("cre"), session.user.id, `label_export:${resultId}`, new Date().toISOString())
		.run();
	ctx.waitUntil(audit(env, session.user.id, "label_exported", JSON.stringify({ resultId })));

	const publicUrl = result.is_public && result.public_slug ? `${origin}/p/${result.public_slug}` : "Private record";
	const labels = Array.from({ length: 6 })
		.map(
			() => `
			<div class="tile-label">
				<strong>${escapeHtml(result.title)}</strong>
				<span>${escapeHtml(result.recipe_name)} on ${escapeHtml(result.clay_body || "unspecified clay")}</span>
				<span>${escapeHtml(result.cone)} / ${escapeHtml(result.atmosphere || "atmosphere not set")}</span>
				<span>${escapeHtml(result.firing_date)} - rating ${result.result_rating}/5</span>
				<small>${escapeHtml(publicUrl)}</small>
			</div>`,
		)
		.join("");
	return renderPage(
		"Printable labels",
		`<section class="print-actions"><button class="button primary" onclick="window.print()">Print labels</button><a class="button" href="/dashboard">Back</a></section><section class="label-sheet">${labels}</section>`,
		{ session },
	);
}

async function handlePublicCard(env: Env, slug: string): Promise<Response> {
	const result = await env.DB.prepare(
		`SELECT r.*, recipes.name AS recipe_name, recipes.clay_body, firings.kiln_name, firings.firing_date, firings.cone, firings.atmosphere
		 FROM results r
		 JOIN recipes ON recipes.id = r.recipe_id
		 JOIN firings ON firings.id = r.firing_id
		 WHERE r.public_slug = ? AND r.is_public = 1`,
	)
		.bind(slug)
		.first<ResultRecord>();
	if (!result) return renderPage("Not found", errorPanel("This public card is not available."), { status: 404, hideNav: true });

	const body = `
		<section class="public-card">
			<p class="eyebrow">Public glaze result</p>
			<h1>${escapeHtml(result.title)}</h1>
			<div class="fact-grid">
				${fact("Recipe", result.recipe_name)}
				${fact("Clay body", result.clay_body || "Not listed")}
				${fact("Firing", `${result.cone} / ${result.atmosphere || "atmosphere not set"}`)}
				${fact("Kiln date", result.firing_date)}
				${fact("Application", result.application_thickness || "Not listed")}
				${fact("Rating", `${result.result_rating}/5`)}
			</div>
			${result.defect_tags ? `<p class="tag-line">${escapeHtml(result.defect_tags)}</p>` : ""}
			${result.notes ? `<div class="observation"><h2>Observation</h2><p>${escapeHtml(result.notes)}</p></div>` : ""}
			<p class="disclaimer">This page stores user-entered process notes. It does not certify safety, durability, food-contact suitability, or regulatory compliance.</p>
		</section>
	`;
	return renderPage(result.title, body, { hideNav: true });
}

async function handleBilling(env: Env, session: Session): Promise<Response> {
	const balance = await creditBalance(env, session.user.id);
	const stripe = env.STRIPE_CHECKOUT_URL || "";
	const paypal = env.PAYPAL_CHECKOUT_URL || "";
	const body = `
		<section class="narrow">
			<div class="panel stack">
				<p class="eyebrow">Credits</p>
				<h1>${balance} credits available</h1>
				<p>Credits are used for printable label exports. Private records and CSV export remain available without spending credits.</p>
				<div class="price-row"><strong>$7</strong><span>25 label/export credits</span></div>
				<div class="actions">
					${checkoutButton("Stripe checkout", stripe)}
					${checkoutButton("PayPal checkout", paypal)}
				</div>
				<p class="notice">Checkout links are configuration values. This MVP does not collect payment card data directly.</p>
			</div>
		</section>
	`;
	return renderPage("Billing", body, { session });
}

async function handleCsvExport(env: Env, session: Session): Promise<Response> {
	const rows = await env.DB.prepare(
		`SELECT r.title, recipes.name AS recipe_name, recipes.clay_body, firings.kiln_name, firings.firing_date, firings.cone, firings.atmosphere,
		 r.application_thickness, r.result_rating, r.defect_tags, r.notes, r.is_public, r.created_at
		 FROM results r
		 JOIN recipes ON recipes.id = r.recipe_id
		 JOIN firings ON firings.id = r.firing_id
		 WHERE r.user_id = ?
		 ORDER BY r.created_at DESC`,
	)
		.bind(session.user.id)
		.all<Record<string, unknown>>();
	const headers = [
		"title",
		"recipe_name",
		"clay_body",
		"kiln_name",
		"firing_date",
		"cone",
		"atmosphere",
		"application_thickness",
		"result_rating",
		"defect_tags",
		"notes",
		"is_public",
		"created_at",
	];
	const csv = [headers.join(","), ...(rows.results ?? []).map((row) => headers.map((key) => csvEscape(row[key])).join(","))].join("\n");
	return new Response(csv, {
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": 'attachment; filename="glazeledger-results.csv"',
			"Cache-Control": "no-store",
		},
	});
}

async function getResult(env: Env, resultId: string, userId: string): Promise<ResultRecord | null> {
	return env.DB.prepare(
		`SELECT r.*, recipes.name AS recipe_name, recipes.clay_body, firings.kiln_name, firings.firing_date, firings.cone, firings.atmosphere
		 FROM results r
		 JOIN recipes ON recipes.id = r.recipe_id
		 JOIN firings ON firings.id = r.firing_id
		 WHERE r.id = ? AND r.user_id = ?`,
	)
		.bind(resultId, userId)
		.first<ResultRecord>();
}

async function getSession(request: Request, env: Env): Promise<Session | null> {
	const cookies = parseCookies(request.headers.get("Cookie") || "");
	const token = cookies[SESSION_COOKIE];
	if (!token || token.length < 32 || token.length > 160) return null;
	const tokenHash = await sha256Hex(token);
	const row = await env.DB.prepare(
		`SELECT sessions.token_hash, sessions.csrf_token, users.id AS user_id, users.username
		 FROM sessions
		 JOIN users ON users.id = sessions.user_id
		 WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
	)
		.bind(tokenHash, new Date().toISOString())
		.first<{ token_hash: string; csrf_token: string; user_id: string; username: string }>();
	if (!row) return null;
	return {
		tokenHash: row.token_hash,
		csrfToken: row.csrf_token,
		user: { id: row.user_id, username: row.username },
	};
}

async function createSessionResponse(env: Env, userId: string, location: string, request: Request): Promise<Response> {
	const token = randomToken(32);
	const tokenHash = await sha256Hex(token);
	const csrf = randomToken(24);
	const now = new Date();
	const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
	await env.DB.prepare(
		"INSERT INTO sessions (token_hash, user_id, csrf_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
	)
		.bind(tokenHash, userId, csrf, now.toISOString(), expires.toISOString())
		.run();
	const response = redirect(location, request);
	response.headers.append("Set-Cookie", sessionCookie(token, expires));
	return response;
}

async function hashPassword(password: string, saltBase64?: string, iterations = PASSWORD_ITERATIONS): Promise<{ hash: string; salt: string }> {
	const salt = saltBase64 ? fromBase64(saltBase64) : crypto.getRandomValues(new Uint8Array(16));
	const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
	const saltBuffer = new ArrayBuffer(salt.byteLength);
	new Uint8Array(saltBuffer).set(salt);
	const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: saltBuffer, iterations, hash: "SHA-256" }, key, 256);
	return { hash: toBase64(new Uint8Array(bits)), salt: toBase64(salt) };
}

async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomToken(bytes: number): string {
	return toBase64(crypto.getRandomValues(new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function id(prefix: string): string {
	const bytes = crypto.getRandomValues(new Uint8Array(12));
	const value = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
	return `${prefix}_${value}`;
}

function toBase64(bytes: Uint8Array): string {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
	const binary = atob(value);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

function constantTimeEqual(left: string, right: string): boolean {
	if (left.length !== right.length) return false;
	let diff = 0;
	for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
	return diff === 0;
}

async function safeFormData(request: Request): Promise<FormData> {
	const clone = request.clone();
	const text = await clone.text();
	if (text.length > MAX_BODY_LENGTH) throw new Error("Request body too large.");
	return new Request(request.url, { method: request.method, headers: request.headers, body: text }).formData();
}

function readText(form: FormData, name: string, min: number, max: number): FieldResult {
	const value = form.get(name);
	if (typeof value !== "string") return { ok: false, message: `${name} is required.` };
	const trimmed = value.trim();
	if (trimmed.length < min) return { ok: false, message: `${name} must be at least ${min} characters.` };
	if (trimmed.length > max) return { ok: false, message: `${name} must be ${max} characters or fewer.` };
	return { ok: true, value: trimmed };
}

function optionalText(form: FormData, name: string, max: number): string {
	const value = form.get(name);
	if (typeof value !== "string") return "";
	return value.trim().slice(0, max);
}

function readDate(form: FormData, name: string): FieldResult {
	const value = readText(form, name, 10, 10);
	if (!value.ok) return value;
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value.value)) return { ok: false, message: `${name} must be a YYYY-MM-DD date.` };
	return value;
}

function readInteger(form: FormData, name: string, min: number, max: number): { ok: true; value: number } | { ok: false; message: string } {
	const value = form.get(name);
	if (typeof value !== "string") return { ok: false, message: `${name} is required.` };
	const parsed = Number.parseInt(value, 10);
	if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
		return { ok: false, message: `${name} must be between ${min} and ${max}.` };
	}
	return { ok: true, value: parsed };
}

function requireCsrf(form: FormData, session: Session): { ok: true } | { ok: false; message: string } {
	const token = form.get("_csrf");
	if (typeof token !== "string" || !constantTimeEqual(token, session.csrfToken)) {
		return { ok: false, message: "The form expired. Refresh and try again." };
	}
	return { ok: true };
}

function firstError(...fields: ({ ok: boolean; message?: string } | FieldResult)[]): string {
	for (const field of fields) {
		if (!field.ok) return field.message ?? "Invalid input.";
	}
	return "Invalid input.";
}

async function creditBalance(env: Env, userId: string): Promise<number> {
	const row = await env.DB.prepare("SELECT COALESCE(SUM(delta), 0) AS balance FROM credit_events WHERE user_id = ?")
		.bind(userId)
		.first<{ balance: number }>();
	return Number(row?.balance ?? 0);
}

function defaultCredits(env: Env): number {
	const parsed = Number.parseInt(env.DEFAULT_FREE_CREDITS || "5", 10);
	return Number.isFinite(parsed) && parsed >= 0 ? parsed : 5;
}

async function audit(env: Env, userId: string | null, eventType: string, metadata: string): Promise<void> {
	try {
		await env.DB.prepare("INSERT INTO audit_events (id, user_id, event_type, metadata, created_at) VALUES (?, ?, ?, ?, ?)")
			.bind(id("aud"), userId, eventType, metadata.slice(0, 1000), new Date().toISOString())
			.run();
	} catch (error) {
		log("warn", "audit_failed", { eventType, error: String(error) });
	}
}

function renderPage(
	title: string,
	body: string,
	options: { status?: number; session?: Session | null; hideNav?: boolean } = {},
): Response {
	const logoutToken = options.session ? csrfField(options.session) : "";
	const nav = options.hideNav
		? ""
		: `<header class="topbar">
			<a class="brand" href="/dashboard">GlazeLedger</a>
			<nav>
				<a href="/dashboard">Dashboard</a>
				<a href="/billing">Credits</a>
				<a href="/export.csv">Export CSV</a>
				<form method="post" action="/logout">${logoutToken}<button type="submit">Logout</button></form>
			</nav>
		</header>`;
	const html = `<!doctype html>
	<html lang="en">
	<head>
		<meta charset="utf-8">
		<meta name="viewport" content="width=device-width, initial-scale=1">
		<title>${escapeHtml(title)} - GlazeLedger</title>
		<style>${styles()}</style>
	</head>
	<body>
		${nav}
		<main>${body}</main>
		<footer class="footer">GlazeLedger stores user-entered process notes. It does not certify safety, durability, food-contact suitability, or regulatory compliance.</footer>
	</body>
	</html>`;
	return new Response(html, {
		status: options.status ?? 200,
		headers: {
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "no-store",
			"Content-Security-Policy": "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
			"X-Content-Type-Options": "nosniff",
			"Referrer-Policy": "strict-origin-when-cross-origin",
		},
	});
}

function recordPanel<T>(title: string, rows: T[], rowRenderer: (row: T) => string, href: string, action: string): string {
	return `
		<section class="panel">
			<div class="panel-head">
				<h2>${escapeHtml(title)}</h2>
				<a class="button compact" href="${href}">${escapeHtml(action)}</a>
			</div>
			${rows.length ? `<div class="record-list">${rows.map(rowRenderer).join("")}</div>` : `<p class="empty">No records yet.</p>`}
		</section>
	`;
}

function recipeRow(recipe: Recipe): string {
	return `<div class="record-row"><strong>${escapeHtml(recipe.name)}</strong><span>${escapeHtml(recipe.clay_body || "Clay body not set")}</span></div>`;
}

function firingRow(firing: Firing): string {
	return `<div class="record-row"><strong>${escapeHtml(firing.kiln_name)}</strong><span>${escapeHtml(`${firing.firing_date} - ${firing.cone} - ${firing.atmosphere || "atmosphere not set"}`)}</span></div>`;
}

function resultList(results: ResultRecord[], session: Session): string {
	if (!results.length) return `<p class="empty">No result cards yet.</p>`;
	return `<div class="result-grid">${results.map((result) => resultCard(result, session)).join("")}</div>`;
}

function resultCard(result: ResultRecord, session: Session): string {
	const publicLink = result.is_public && result.public_slug ? `<a class="subtle-link" href="/p/${escapeAttr(result.public_slug)}">Public card</a>` : "";
	const publishAction =
		result.is_public === 1
			? `<form method="post" action="/results/${escapeAttr(result.id)}/unpublish">${csrfField(session)}<button class="button compact" type="submit">Unpublish</button></form>`
			: `<form method="post" action="/results/${escapeAttr(result.id)}/publish">${csrfField(session)}<button class="button compact" type="submit">Publish</button></form>`;
	return `
		<article class="result-card">
			<div>
				<h3>${escapeHtml(result.title)}</h3>
				<p>${escapeHtml(result.recipe_name)} - ${escapeHtml(result.cone)} - rating ${result.result_rating}/5</p>
				${result.defect_tags ? `<p class="tag-line">${escapeHtml(result.defect_tags)}</p>` : ""}
				${publicLink}
			</div>
			<div class="card-actions">
				${publishAction}
				<form method="post" action="/results/${escapeAttr(result.id)}/labels">${csrfField(session)}<button class="button compact primary" type="submit">Print labels</button></form>
			</div>
		</article>
	`;
}

function csrfField(session: Session): string {
	return `<input type="hidden" name="_csrf" value="${escapeAttr(session.csrfToken)}">`;
}

function errorPanel(message: string): string {
	return `<section class="narrow"><div class="panel"><p class="error">${escapeHtml(message)}</p><a class="button" href="/dashboard">Back to dashboard</a></div></section>`;
}

function fact(label: string, value: string): string {
	return `<div class="fact"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
}

function checkoutButton(label: string, url: string): string {
	if (!url) return `<button class="button" disabled>${escapeHtml(label)} not configured</button>`;
	return `<a class="button primary" href="${escapeAttr(url)}" rel="nofollow">${escapeHtml(label)}</a>`;
}

function sessionCookie(token: string, expires: Date): string {
	return `${SESSION_COOKIE}=${token}; Expires=${expires.toUTCString()}; Max-Age=${SESSION_DAYS * 24 * 60 * 60}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

function deleteCookie(): string {
	return `${SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

function parseCookies(header: string): Record<string, string> {
	const result: Record<string, string> = {};
	for (const part of header.split(";")) {
		const [rawName, ...rawValue] = part.trim().split("=");
		if (!rawName || rawValue.length === 0) continue;
		result[rawName] = rawValue.join("=");
	}
	return result;
}

function redirect(path: string, request: Request): Response {
	return Response.redirect(new URL(path, request.url).toString(), 303);
}

function json(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
	});
}

function escapeHtml(value: unknown): string {
	return String(value ?? "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#039;");
}

function escapeAttr(value: unknown): string {
	return escapeHtml(value);
}

function csvEscape(value: unknown): string {
	const text = String(value ?? "");
	if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
	return text;
}

function log(level: "info" | "warn" | "error", event: string, data: Record<string, unknown>): void {
	const line = JSON.stringify({ level, event, at: new Date().toISOString(), ...data });
	if (level === "error") console.error(line);
	else if (level === "warn") console.warn(line);
	else console.info(line);
}

function styles(): string {
	return `
		:root {
			color-scheme: light;
			--ink: #1e2930;
			--muted: #60717b;
			--line: #d9e1e4;
			--paper: #f7f8f5;
			--panel: #ffffff;
			--teal: #0f766e;
			--teal-dark: #115e59;
			--clay: #b85c38;
			--sage: #637d55;
			--danger: #9f1239;
		}
		* { box-sizing: border-box; }
		body {
			margin: 0;
			font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
			background: var(--paper);
			color: var(--ink);
			line-height: 1.5;
		}
		a { color: var(--teal-dark); }
		main { width: min(1120px, calc(100% - 32px)); margin: 0 auto; padding: 28px 0 52px; }
		.topbar {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 16px;
			padding: 14px max(16px, calc((100vw - 1120px) / 2));
			background: #ffffff;
			border-bottom: 1px solid var(--line);
			position: sticky;
			top: 0;
			z-index: 3;
		}
		.brand { font-weight: 800; text-decoration: none; color: var(--ink); }
		nav { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
		nav a, nav button {
			color: var(--muted);
			background: transparent;
			border: 0;
			font: inherit;
			cursor: pointer;
			text-decoration: none;
			padding: 6px 0;
		}
		h1, h2, h3, p { margin-top: 0; }
		h1 { font-size: clamp(2rem, 4vw, 4rem); line-height: 1.05; max-width: 780px; }
		h2 { font-size: 1.15rem; }
		h3 { font-size: 1rem; margin-bottom: 6px; }
		.lede { color: var(--muted); font-size: 1.08rem; max-width: 680px; }
		.eyebrow {
			margin-bottom: 10px;
			color: var(--clay);
			text-transform: uppercase;
			font-size: .78rem;
			font-weight: 800;
		}
		.panel, .metric-panel, .result-card {
			background: var(--panel);
			border: 1px solid var(--line);
			border-radius: 8px;
			box-shadow: 0 1px 0 rgba(30, 41, 48, .04);
		}
		.panel { padding: 20px; }
		.hero-grid, .split-auth, .columns {
			display: grid;
			grid-template-columns: minmax(0, 1.4fr) minmax(280px, .6fr);
			gap: 20px;
			align-items: stretch;
		}
		.hero-grid { margin-bottom: 20px; }
		.metric-panel {
			padding: 24px;
			display: flex;
			flex-direction: column;
			justify-content: center;
			min-height: 190px;
		}
		.metric-value { font-size: 3rem; font-weight: 800; color: var(--teal-dark); }
		.metric-label { color: var(--muted); margin-bottom: 12px; }
		.actions, .card-actions { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
		.button {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			min-height: 40px;
			padding: 9px 14px;
			border-radius: 7px;
			border: 1px solid var(--line);
			background: #ffffff;
			color: var(--ink);
			text-decoration: none;
			font-weight: 700;
			cursor: pointer;
		}
		.button.primary { background: var(--teal); border-color: var(--teal); color: #ffffff; }
		.button.compact { min-height: 34px; padding: 6px 10px; font-size: .9rem; }
		.button.full { width: 100%; }
		.button:disabled { opacity: .55; cursor: not-allowed; }
		.panel-head {
			display: flex;
			justify-content: space-between;
			gap: 12px;
			align-items: center;
			margin-bottom: 14px;
		}
		.record-list { display: grid; gap: 10px; }
		.record-row {
			display: grid;
			gap: 2px;
			padding: 10px 0;
			border-bottom: 1px solid var(--line);
		}
		.record-row:last-child { border-bottom: 0; }
		.record-row span, .empty, .notice, .subtle-link { color: var(--muted); }
		.result-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
		.result-card { padding: 16px; display: grid; gap: 14px; align-content: space-between; }
		.tag-line { color: var(--sage); font-weight: 700; }
		.narrow { max-width: 680px; margin: 0 auto; }
		.stack { display: grid; gap: 14px; }
		label { display: grid; gap: 6px; color: var(--muted); font-weight: 700; }
		input, textarea, select {
			width: 100%;
			border: 1px solid var(--line);
			border-radius: 7px;
			padding: 10px 12px;
			font: inherit;
			color: var(--ink);
			background: #ffffff;
		}
		textarea { resize: vertical; }
		.error { color: var(--danger); font-weight: 700; }
		.notice { border-left: 4px solid var(--clay); padding: 10px 12px; background: #fff7ed; }
		.auth-grid { display: grid; gap: 16px; }
		.auth-panel { min-width: 0; }
		.check-list { padding-left: 18px; color: var(--muted); }
		.public-card { max-width: 860px; margin: 0 auto; background: #ffffff; border: 1px solid var(--line); border-radius: 8px; padding: 28px; }
		.fact-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin: 20px 0; }
		.fact { display: grid; gap: 5px; border-left: 3px solid var(--teal); padding: 10px 12px; background: #f8fbfa; }
		.fact span { color: var(--muted); font-size: .85rem; }
		.observation { border-top: 1px solid var(--line); margin-top: 20px; padding-top: 20px; }
		.disclaimer, .footer { color: var(--muted); font-size: .88rem; }
		.footer { width: min(1120px, calc(100% - 32px)); margin: 0 auto 24px; }
		.price-row { display: flex; align-items: baseline; gap: 12px; padding: 12px; border: 1px solid var(--line); border-radius: 8px; }
		.price-row strong { font-size: 1.6rem; color: var(--teal-dark); }
		.label-sheet { display: grid; grid-template-columns: repeat(2, minmax(220px, 1fr)); gap: 14px; }
		.tile-label { min-height: 150px; border: 1px dashed #71818a; border-radius: 6px; padding: 12px; display: grid; gap: 5px; background: #ffffff; }
		.tile-label small { color: var(--muted); word-break: break-word; }
		.print-actions { display: flex; gap: 10px; margin-bottom: 16px; }
		@media (max-width: 760px) {
			.hero-grid, .split-auth, .columns { grid-template-columns: 1fr; }
			.topbar { align-items: flex-start; flex-direction: column; }
			main { width: min(100% - 24px, 1120px); }
			.label-sheet { grid-template-columns: 1fr; }
		}
		@media print {
			.topbar, .footer, .print-actions { display: none; }
			body { background: #ffffff; }
			main { width: 100%; padding: 0; }
			.label-sheet { grid-template-columns: repeat(2, 1fr); }
			.tile-label { break-inside: avoid; }
		}
	`;
}
