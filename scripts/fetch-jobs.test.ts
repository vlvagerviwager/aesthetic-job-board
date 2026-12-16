import { describe, expect, test } from "bun:test";
import {
  buildJobListing,
  DEFAULT_BOARD_URLS,
  extractSalaryFromDetail,
  fetchAshbyBoardListings,
  fetchCoreweaveListings,
  fetchFeeldListings,
  fetchGreenhouseBoardListings,
  fetchPietaListings,
  fetchReapListings,
  fetchSourceJobs,
  fetchUphealListings,
  mapAshbyPostingToListing,
  mapBambooHrJobToListing,
  mapGreenhouseJobToListing,
  parseActivelinkDate,
  parseAwarePage,
  parseBambooHrClosingDate,
  parseBambooHrDate,
  parseDrccPage,
  parseIsoDateOrNow,
  parsePietaClosingDate,
  parsePietaDetail,
  parsePietaPage,
  parsePublicjobsDate,
  parseRisePage,
  parseUphealPage,
  readElementText,
  resolvePublicjobsUrl,
  slugify,
} from "./fetch-jobs";
import { withMockedFetch } from "../test/helpers";

describe("slugify", () => {
  test("lowercases and dash-separates words", () => {
    expect(slugify("Helpline Therapist – Support Team")).toBe("helpline-therapist-support-team");
  });

  test("collapses leading and trailing separators", () => {
    expect(slugify("  €30k Role!  ")).toBe("30k-role");
  });

  test("truncates to the max length on a separator boundary", () => {
    const slug = slugify("Child & Adolescent Psychotherapist Required For Cork", 20);
    expect(slug.length).toBeLessThanOrEqual(20);
    expect(slug).toBe("child-adolescent");
  });

  test("keeps short slugs untouched by truncation", () => {
    expect(slugify("Therapist", 20)).toBe("therapist");
  });
});

describe("parseIsoDateOrNow", () => {
  test("normalises valid ISO strings", () => {
    expect(parseIsoDateOrNow("2026-10-21T08:21:21.205Z")).toBe("2026-10-21T08:21:21.205Z");
  });

  test("falls back to now for empty input", () => {
    const before = Date.now();
    const parsed = Date.parse(parseIsoDateOrNow(""));
    expect(Number.isNaN(parsed)).toBe(false);
    expect(parsed).toBeGreaterThanOrEqual(before - 1000);
  });

  test("falls back to now for garbage input", () => {
    const parsed = Date.parse(parseIsoDateOrNow("not a date"));
    expect(Number.isNaN(parsed)).toBe(false);
  });
});

describe("buildJobListing", () => {
  const baseFields = {
    id: "drcc-1",
    source: "drcc" as const,
    title: "Counsellor",
    url: "https://example.com/1",
    organisation: "Example Org",
    locationRaw: "Dublin",
    summary: "Support role",
    postedDate: "2026-09-01T09:00:00.000Z",
  };

  test("fills hidden, salary and closing date defaults", () => {
    const listing = buildJobListing(baseFields);
    expect(listing.hidden).toBe(false);
    expect(listing.salary).toBe("");
    expect(listing.closingDate).toBe("");
  });

  test("detects work mode from the text fields by default", () => {
    expect(buildJobListing({ ...baseFields, locationRaw: "Remote" }).workMode).toBe("remote");
    expect(buildJobListing(baseFields).workMode).toBe("onsite");
  });

  test("respects an explicit work mode override", () => {
    const listing = buildJobListing({ ...baseFields, locationRaw: "Cork", workMode: "remote" });
    expect(listing.workMode).toBe("remote");
  });
});

describe("readElementText", () => {
  test("normalises whitespace inside text", () => {
    const selection = { first: () => ({ text: () => "  Hello\n\t  world  " }) };
    expect(readElementText(selection)).toBe("Hello world");
  });
});

describe("parsePublicjobsDate", () => {
  test("parses a standard board date", () => {
    expect(parsePublicjobsDate("08 Sep 2026")).toBe("2026-09-08T09:00:00.000Z");
  });

  test("pads single digit days", () => {
    expect(parsePublicjobsDate("5 Jan 2026")).toBe("2026-01-05T09:00:00.000Z");
  });

  test("falls back to now for malformed input", () => {
    const before = Date.now();
    const parsed = Date.parse(parsePublicjobsDate("not a date"));
    expect(Number.isNaN(parsed)).toBe(false);
    expect(parsed).toBeGreaterThanOrEqual(before - 1000);
  });

  test("falls back to now for unknown month", () => {
    expect(Number.isNaN(Date.parse(parsePublicjobsDate("08 Foo 2026")))).toBe(false);
  });
});

describe("parseActivelinkDate", () => {
  test("parses a bare board date at 09:00 UTC", () => {
    expect(parseActivelinkDate("2026-09-08")).toBe("2026-09-08T09:00:00.000Z");
  });

  test("parses full ISO datetimes without appending a second time", () => {
    expect(parseActivelinkDate("2026-09-08T00:00:00+01:00")).toBe("2026-09-07T23:00:00.000Z");
  });

  test("falls back to now for garbage", () => {
    const before = Date.now();
    const parsed = Date.parse(parseActivelinkDate("definitely not a date"));
    expect(Number.isNaN(parsed)).toBe(false);
    expect(parsed).toBeGreaterThanOrEqual(before - 1000);
  });

  test("falls back to now for empty input", () => {
    expect(Number.isNaN(Date.parse(parseActivelinkDate("")))).toBe(false);
  });
});

describe("mapAshbyPostingToListing", () => {
  test("maps a full posting", () => {
    const listing = mapAshbyPostingToListing(
      {
        id: "1a8e6c59-9eb5-4d62-94f9-871fc9a7c0d4",
        title: "Remote Head of UX (m/f/d)",
        department: "Product & Engineering",
        team: "Product & Engineering",
        employmentType: "FullTime",
        location: "Remote Germany",
        secondaryLocations: [{ location: "Remote Portugal" }],
        publishedAt: "2026-08-19T10:23:43.607+00:00",
        jobUrl: "https://jobs.ashbyhq.com/tem/1a8e6c59",
        compensationTierSummary: null,
      },
      "tem",
      "Tem",
    );
    expect(listing?.id).toBe("tem-1a8e6c59");
    expect(listing?.locationRaw).toBe("Remote Germany; Remote Portugal");
    expect(listing?.workMode).toBe("remote");
    expect(listing?.postedDate).toBe("2026-08-19T10:23:43.607Z");
    expect(listing?.salary).toBe("");
  });

  test("uses Ashby workplaceType for remote roles", () => {
    const listing = mapAshbyPostingToListing(
      {
        id: "abc12345",
        title: "Field Marketing Manager",
        location: "Europe (+/- 3 hours)",
        publishedAt: "2026-09-15T08:14:40.542+00:00",
        jobUrl: "https://jobs.ashbyhq.com/GitBook/abc12345",
        isRemote: true,
        workplaceType: "Remote",
      },
      "gitbook",
      "GitBook",
    );
    expect(listing?.locationRaw).toBe("Europe (+/- 3 hours); Remote");
    expect(listing?.workMode).toBe("remote");
  });

  test("prefers hybrid workplaceType over isRemote", () => {
    const listing = mapAshbyPostingToListing(
      {
        id: "abc12345",
        title: "AI Research Engineer",
        location: "Hybrid (UK)",
        jobUrl: "https://jobs.ashbyhq.com/PostHog/abc12345",
        isRemote: true,
        workplaceType: "Hybrid",
      },
      "posthog",
      "PostHog",
    );
    expect(listing?.locationRaw).toBe("Hybrid (UK)");
    expect(listing?.workMode).toBe("hybrid");
  });

  test("falls back to isRemote when workplaceType is missing", () => {
    const listing = mapAshbyPostingToListing(
      {
        id: "abc12345",
        title: "Staff Engineer",
        location: "United Kingdom",
        jobUrl: "https://jobs.ashbyhq.com/tem/abc12345",
        isRemote: true,
      },
      "tem",
      "Tem",
    );
    expect(listing?.locationRaw).toBe("United Kingdom; Remote");
    expect(listing?.workMode).toBe("remote");
  });

  test("adds Remote when the title marks a role remote", () => {
    const listing = mapAshbyPostingToListing(
      {
        id: "abc12345",
        title: "Senior Software Engineer (US Remote)",
        location: "United States",
        jobUrl: "https://jobs.ashbyhq.com/clickhouse/abc12345",
      },
      "clickhouse",
      "ClickHouse",
    );
    expect(listing?.locationRaw).toBe("United States; Remote");
    expect(listing?.workMode).toBe("remote");
  });

  test("falls back to Remote with no locations", () => {
    const listing = mapAshbyPostingToListing(
      { id: "abc", title: "Engineer", jobUrl: "https://example.com/j" },
      "tem",
      "Tem",
    );
    expect(listing?.locationRaw).toBe("Remote");
  });

  test("rejects postings missing id, title, or url", () => {
    expect(mapAshbyPostingToListing({ title: "T", jobUrl: "https://example.com" }, "tem", "Tem")).toBeNull();
    expect(mapAshbyPostingToListing({ id: "a", jobUrl: "https://example.com" }, "tem", "Tem")).toBeNull();
    expect(mapAshbyPostingToListing({ id: "a", title: "T" }, "tem", "Tem")).toBeNull();
  });

  test("rejects unsafe urls", () => {
    expect(
      mapAshbyPostingToListing({ id: "a", title: "T", jobUrl: "javascript:alert(1)" }, "tem", "Tem"),
    ).toBeNull();
  });
});

describe("fetchAshbyBoardListings", () => {
  test("treats a valid empty board as no current openings", async () => {
    const jobs = await withMockedFetch(
      () => new Response(JSON.stringify({ jobs: [], apiVersion: "1" })),
      () => fetchAshbyBoardListings("gitbook", "GitBook", DEFAULT_BOARD_URLS.gitbook),
    );
    expect(jobs).toHaveLength(0);
  });

  test("still throws when postings are present but none are usable", async () => {
    await expect(
      withMockedFetch(
        () => new Response(JSON.stringify({ jobs: [{ title: "Engineer" }] })),
        () => fetchAshbyBoardListings("gitbook", "GitBook", DEFAULT_BOARD_URLS.gitbook),
      ),
    ).rejects.toThrow(/none were usable/);
  });
});

describe("fetchSourceJobs", () => {
  const previousGitbookJob = buildJobListing({
    id: "gitbook-abc12345",
    source: "gitbook",
    title: "Staff Engineer",
    url: "https://jobs.ashbyhq.com/GitBook/abc12345",
    organisation: "GitBook",
    locationRaw: "Remote",
    summary: "Engineering",
    postedDate: "2026-01-01T00:00:00.000Z",
  });

  const context = {
    boardUrls: DEFAULT_BOARD_URLS,
    previousSalaries: new Map<string, string>(),
    previousPostedDates: new Map<string, string>(),
  };

  test("keeps previously published roles when a source fails", async () => {
    const outcome = await withMockedFetch(
      () => new Response("not json"),
      () => fetchSourceJobs("gitbook", context, [previousGitbookJob]),
    );
    expect(outcome.failed).toBe(true);
    expect(outcome.jobs).toEqual([previousGitbookJob]);
  });

  test("returns no roles when an empty board succeeds", async () => {
    const outcome = await withMockedFetch(
      () => new Response(JSON.stringify({ jobs: [] })),
      () => fetchSourceJobs("gitbook", context, [previousGitbookJob]),
    );
    expect(outcome.failed).toBe(false);
    expect(outcome.jobs).toHaveLength(0);
  });

  for (const sourceId of Object.keys(DEFAULT_BOARD_URLS) as Array<keyof typeof DEFAULT_BOARD_URLS>) {
    test(`treats an empty ${sourceId} result as a successful empty board`, async () => {
      const outcome = await withMockedFetch(
        () => {
          if (sourceId === "spunout") {
            return new Response(JSON.stringify({ result: [] }));
          }
          if (sourceId === "reap") {
            return new Response(JSON.stringify({ items: [] }));
          }
          if (
            sourceId === "gitbook" ||
            sourceId === "clickhouse" ||
            sourceId === "posthog" ||
            sourceId === "tem" ||
            sourceId === "coder" ||
            sourceId === "pokemon" ||
            sourceId === "feeld" ||
            sourceId === "coreweave"
          ) {
            return new Response(JSON.stringify({ jobs: [] }));
          }
          return new Response("<html><body></body></html>", { headers: { "content-type": "text/html" } });
        },
        () => fetchSourceJobs(sourceId, context, []),
      );
      expect(outcome.failed).toBe(false);
      expect(outcome.jobs).toHaveLength(0);
    });
  }
});

describe("BambooHR", () => {
  const posting = {
    id: "89",
    jobOpeningName: "Junior Data Analyst",
    departmentLabel: "Governance & Policy",
    employmentStatusLabel: "Fixed-Term",
    employmentType: null,
    location: { city: "Dublin", state: "Dublin", addressCountry: "Ireland" },
    jobOpeningShareUrl: "https://spunout.bamboohr.com/careers/89",
    description:
      "<p><strong>Location:</strong> Hybrid (Ireland) - requirement to attend the office (Dublin 7) for meetings/training as required</p><p>Application Closing Date : Midnight, Monday, 30th November 2026</p>",
    compensation: " Internal Pay Grade: Officer Grade 1: €35,500 - €46,300 per annum ",
    datePosted: "2026-11-20",
  };

  test("maps a BambooHR posting", () => {
    const listing = mapBambooHrJobToListing(posting, "spunout", "SpunOut");
    expect(listing?.id).toBe("spunout-89");
    expect(listing?.locationRaw).toBe("Dublin, Ireland");
    expect(listing?.summary).toBe("Governance & Policy · Fixed-Term");
    expect(listing?.workMode).toBe("hybrid");
    expect(listing?.salary).toContain("€35,500");
    expect(listing?.postedDate).toBe("2026-11-20T09:00:00.000Z");
    expect(listing?.closingDate).toBe("2026-11-30T09:00:00.000Z");
  });

  test("falls back to Ireland when no location is provided", () => {
    const listing = mapBambooHrJobToListing(
      { id: "90", jobOpeningName: "Analyst", jobOpeningShareUrl: "https://example.com/90" },
      "spunout",
      "SpunOut",
    );
    expect(listing?.locationRaw).toBe("Ireland");
  });

  test("rejects postings missing id, title, or url", () => {
    expect(mapBambooHrJobToListing({ jobOpeningName: "A", jobOpeningShareUrl: "https://example.com" }, "spunout", "SpunOut")).toBeNull();
    expect(mapBambooHrJobToListing({ id: "1", jobOpeningShareUrl: "https://example.com" }, "spunout", "SpunOut")).toBeNull();
    expect(mapBambooHrJobToListing({ id: "1", jobOpeningName: "A" }, "spunout", "SpunOut")).toBeNull();
  });

  test("parses the labelled closing date", () => {
    expect(parseBambooHrClosingDate("Application Closing Date : Midnight, Monday, 30th November 2026")).toBe(
      "2026-11-30T09:00:00.000Z",
    );
    expect(parseBambooHrClosingDate("No deadline mentioned")).toBe("");
  });

  test("parses date-only posted dates at Dublin morning time", () => {
    expect(parseBambooHrDate("2026-11-20")).toBe("2026-11-20T09:00:00.000Z");
  });
});

describe("resolvePublicjobsUrl", () => {
  test("resolves relative hrefs against the board URL", () => {
    expect(resolvePublicjobsUrl("/opp/8550", "https://publicjobs.tal.net/board/")).toBe(
      "https://publicjobs.tal.net/opp/8550",
    );
  });

  test("keeps absolute hrefs", () => {
    expect(resolvePublicjobsUrl("https://example.com/role", "https://publicjobs.tal.net/board/")).toBe(
      "https://example.com/role",
    );
  });
});

describe("extractSalaryFromDetail", () => {
  test("extracts labelled salary paragraphs", () => {
    const html = `<div><p><strong>Salary:</strong> €35,000 per annum, commensurate with experience</p></div>`;
    expect(extractSalaryFromDetail(html)).toContain("€35,000");
  });

  test("ignores paragraphs without pay content", () => {
    const html = `<div><p>Salary: we offer a friendly team and flexible hours</p></div>`;
    expect(extractSalaryFromDetail(html)).toBe("");
  });

  test("returns empty string when no salary present", () => {
    expect(extractSalaryFromDetail(`<div><p>Great role, apply now</p></div>`)).toBe("");
  });
});

describe("mapGreenhouseJobToListing", () => {
  test("maps a full Greenhouse job", () => {
    const listing = mapGreenhouseJobToListing(
      {
        id: 7657434003,
        title: "Application Security Engineer",
        absolute_url: "https://job-boards.greenhouse.io/pokemoncareers/jobs/7657434003",
        location: { name: "London, England, United Kingdom" },
        updated_at: "2026-07-15T17:08:28-04:00",
        first_published: "2026-03-10T11:35:39-04:00",
      },
      "pokemon",
      "The Pokémon Company International",
    );
    expect(listing?.id).toBe("pokemon-76574340");
    expect(listing?.title).toBe("Application Security Engineer");
    expect(listing?.locationRaw).toBe("London, England, United Kingdom");
    expect(listing?.organisation).toBe("The Pokémon Company International");
  });

  test("rejects jobs missing id, title, or url", () => {
    expect(mapGreenhouseJobToListing({ id: 0, title: "", absolute_url: "", location: { name: "" }, updated_at: "", first_published: "" }, "pokemon", "P")).toBeNull();
  });
});

describe("parseDrccPage", () => {
  test("extracts DRCC vacancies", () => {
    const html = `<html><body><div id="content">
      <h3>Crisis Support Therapist</h3>
      <ul><li><strong>Location:</strong> Dublin</li></ul>
      <p><strong>Salary:</strong> €58,958 per annum</p>
      <p>19th June 2026 @ COB</p>
    </div></body></html>`;
    const jobs = parseDrccPage(html, "https://www.drcc.ie/about/vacancies/");
    expect(jobs.length).toBeGreaterThanOrEqual(1);
    expect(jobs[0]?.organisation).toBe("Dublin Rape Crisis Centre");
  });

  test("returns empty array when no vacancies found", () => {
    const html = `<html><body><div id="content"><p>No current vacancies.</p></div></body></html>`;
    expect(parseDrccPage(html, "https://www.drcc.ie/about/vacancies/")).toHaveLength(0);
  });
});

describe("parseRisePage", () => {
  test("extracts RISE vacancies from PDF links", () => {
    const html = `<html><body><div class="bde-rich-text-396-105">
      <ul><li><a href="/wp-content/uploads/2026/06/Play-Therapist-Vacancy-2026-06.pdf" target="_blank"><strong>Play Therapist €80 per session (closing date 1st August, 2026)</strong></a></li></ul>
    </div></body></html>`;
    const jobs = parseRisePage(html, "https://risecounselling.ie/vacancies/");
    expect(jobs.length).toBe(1);
    expect(jobs[0]?.title).toBe("Play Therapist");
    expect(jobs[0]?.organisation).toBe("RISE Counselling");
    expect(jobs[0]?.salary).toBe("€80 per session");
    expect(jobs[0]?.locationRaw).toBe("Kilcoole, Co. Wicklow");
  });

  test("returns empty array when no vacancies found", () => {
    const html = `<html><body><div class="bde-rich-text-396-105"><p>No current vacancies.</p></div></body></html>`;
    expect(parseRisePage(html, "https://risecounselling.ie/vacancies/")).toHaveLength(0);
  });
});

describe("fetchReapListings", () => {
  test("parses Reap JSON feed items", async () => {
    const mockJson = {
      items: [
        {
          id: "test-123",
          title: "Billing Analyst",
          url: "https://careers.reap.global/jobs/8376484-billing-analyst",
          date_published: "2026-09-14T22:32:34+08:00",
          content_html: "<p>About Reap</p><p>Salary: €50,000 per annum</p>",
        },
      ],
    };
    const jobs = await withMockedFetch(
      () => new Response(JSON.stringify(mockJson)),
      () => fetchReapListings("https://careers.reap.global/jobs"),
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.title).toBe("Billing Analyst");
    expect(jobs[0]?.source).toBe("reap");
    expect(jobs[0]?.salary).toBe("€50,000 per annum");
  });

  test("returns an empty array when the feed has no items", async () => {
    const jobs = await withMockedFetch(
      () => new Response(JSON.stringify({ items: [] })),
      () => fetchReapListings("https://careers.reap.global/jobs"),
    );
    expect(jobs).toHaveLength(0);
  });
});

describe("fetchFeeldListings", () => {
  test("fetches jobs from the Workable widget API", async () => {
    const mockPayload = {
      name: "Feeld",
      jobs: [
        {
          title: "Director of Global Markets",
          shortcode: "123",
          url: "https://apply.workable.com/j/123",
          description: "<p>We are looking for a Director</p>",
          telecommuting: true,
          published_on: "2026-12-03",
          locations: [{ city: "New York", region: "New York", country: "United States" }],
        },
        {
          title: "VP of Growth",
          shortcode: "456",
          url: "https://apply.workable.com/j/456",
          description: "<p>Lead growth</p>",
          telecommuting: false,
          published_on: "2026-12-01",
          city: "London",
          country: "United Kingdom",
        },
      ],
    };
    const requestedUrls: string[] = [];
    const jobs = await withMockedFetch(
      (input) => {
        requestedUrls.push(String(input));
        return new Response(JSON.stringify(mockPayload), { headers: { "content-type": "application/json" } });
      },
      () => fetchFeeldListings("https://feeld.co/careers"),
    );
    expect(requestedUrls).toEqual(["https://apply.workable.com/api/v1/widget/accounts/feeldco?details=true"]);
    expect(jobs).toHaveLength(2);
    expect(jobs[0]?.title).toBe("Director of Global Markets");
    expect(jobs[0]?.source).toBe("feeld");
    expect(jobs[0]?.id).toBe("feeld-123");
    expect(jobs[0]?.url).toBe("https://apply.workable.com/j/123");
    expect(jobs[0]?.summary).toBe("We are looking for a Director");
    expect(jobs[0]?.locationRaw).toBe("New York, United States, Remote");
    expect(jobs[0]?.workMode).toBe("remote");
    expect(jobs[1]?.locationRaw).toBe("London, United Kingdom");
  });

  test("returns an empty array when the Workable API has no openings", async () => {
    const jobs = await withMockedFetch(
      () => new Response(JSON.stringify({ jobs: [] }), { headers: { "content-type": "application/json" } }),
      () => fetchFeeldListings("https://feeld.co/careers"),
    );
    expect(jobs).toHaveLength(0);
  });

  test("throws when postings are present but none are usable", async () => {
    await expect(
      withMockedFetch(
        () => new Response(JSON.stringify({ jobs: [{}] }), { headers: { "content-type": "application/json" } }),
        () => fetchFeeldListings("https://feeld.co/careers"),
      ),
    ).rejects.toThrow(/none were usable/);
  });
});

describe("fetchGreenhouseBoardListings", () => {
  test("returns an empty array for a valid board with no openings", async () => {
    const jobs = await withMockedFetch(
      () => new Response(JSON.stringify({ jobs: [] })),
      () => fetchGreenhouseBoardListings("pokemon", "The Pokémon Company International", DEFAULT_BOARD_URLS.pokemon),
    );
    expect(jobs).toHaveLength(0);
  });
});

describe("fetchCoreweaveListings", () => {
  test("filters jobs to Ireland/EMEA locations only", async () => {
    const mockJson = {
      jobs: [
        { id: 1, title: "Dublin Engineer", absolute_url: "https://example.com/1", location: { name: "Dublin, Ireland" }, updated_at: "2026-09-01", first_published: "2026-09-01" },
        { id: 2, title: "Europe Role", absolute_url: "https://example.com/2", location: { name: "Europe" }, updated_at: "2026-09-01", first_published: "2026-09-01" },
        { id: 3, title: "US Role", absolute_url: "https://example.com/3", location: { name: "New York, USA" }, updated_at: "2026-09-01", first_published: "2026-09-01" },
      ],
    };
    const jobs = await withMockedFetch(
      () => new Response(JSON.stringify(mockJson)),
      () => fetchCoreweaveListings("coreweave", "CoreWeave", "https://www.coreweave.com/careers/eu"),
    );
    expect(jobs).toHaveLength(2);
    expect(jobs.map((j) => j.title)).toContain("Dublin Engineer");
    expect(jobs.map((j) => j.title)).toContain("Europe Role");
    expect(jobs.map((j) => j.title)).not.toContain("US Role");
  });

  test("returns an empty array when no roles are in Ireland or EMEA", async () => {
    const mockJson = {
      jobs: [
        { id: 1, title: "US Role", absolute_url: "https://example.com/1", location: { name: "New York, USA" }, updated_at: "2026-09-01", first_published: "2026-09-01" },
      ],
    };
    const jobs = await withMockedFetch(
      () => new Response(JSON.stringify(mockJson)),
      () => fetchCoreweaveListings("coreweave", "CoreWeave", "https://www.coreweave.com/careers/eu"),
    );
    expect(jobs).toHaveLength(0);
  });
});

const UPHEAL_PAGE_HTML = `<html><body><div class="uui-career06_list-wrapper"><aside class="w-dyn-list"><div role="list" class="w-dyn-items">
  <div class="collection-item w-dyn-item">
    <div class="uui-career06_item">
      <div class="uui-career06_title-wrapper">
        <div class="uui-career06_heading">Head of Product Design</div>
        <div class="uui-career06_label-wrapper"><div class="uui-badge">Product Design</div></div>
      </div>
      <div class="uui-career06_job-details-wrapper">
        <div class="uui-career06_detail-wrapper"><div class="uui-career06_icon-wrapper"></div><div>Remote - Prague or Europe</div></div>
        <div class="uui-career06_detail-wrapper"><div class="uui-career06_icon-wrapper"></div><div>Full-time</div></div>
      </div>
      <div class="uui-button-row-2"><div class="uui-button-wrapper-2"><a href="/careers/head-of-design">Learn more</a></div></div>
    </div>
  </div>
</div></aside></div></body></html>`;

describe("parseUphealPage", () => {
  test("maps a Webflow career card with sitemap dates", () => {
    const postedDates = new Map([
      ["https://www.upheal.io/careers/head-of-design", "2026-10-21T08:21:21.205Z"],
    ]);
    const jobs = parseUphealPage(UPHEAL_PAGE_HTML, "https://www.upheal.io/careers", postedDates);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.id).toBe("upheal-head-of-design");
    expect(jobs[0]?.source).toBe("upheal");
    expect(jobs[0]?.url).toBe("https://www.upheal.io/careers/head-of-design");
    expect(jobs[0]?.locationRaw).toBe("Remote - Prague or Europe");
    expect(jobs[0]?.summary).toBe("Product Design · Full-time");
    expect(jobs[0]?.workMode).toBe("remote");
    expect(jobs[0]?.postedDate).toBe("2026-10-21T08:21:21.205Z");
  });

  test("returns no jobs when the list is empty", () => {
    expect(parseUphealPage("<html><body></body></html>", "https://www.upheal.io/careers")).toHaveLength(0);
  });
});

describe("fetchUphealListings", () => {
  test("reads posted dates from the sitemap", async () => {
    const sitemapXml = `<urlset><url><loc>https://www.upheal.io/careers/head-of-design</loc><lastmod>2026-10-21T08:21:21.205Z</lastmod></url></urlset>`;
    const jobs = await withMockedFetch(
      (url) => {
        if (url.includes("sitemap.xml")) {
          return new Response(sitemapXml);
        }
        return new Response(UPHEAL_PAGE_HTML, { headers: { "content-type": "text/html" } });
      },
      () => fetchUphealListings("https://www.upheal.io/careers"),
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.postedDate).toBe("2026-10-21T08:21:21.205Z");
  });
});

const PIETA_PAGE_HTML = `<html><body>
  <div class="block_open_positions__tab" data-tab="all">
    <div class="careers_previews">
      <a href="/careers/therapist-helpline-and-service-support-team/" class="career_preview">
        <h3 class="career_preview__heading">Helpline Therapist – Helpline and Service Support Team</h3>
        <p class="career_preview__excerpt">We are seeking compassionate and skilled mental health professionals.</p>
        <div class="career_preview__labels">
          <span class="label label--accent-color-1">Remote</span>
          <span class="label label--primary">Counsellors</span>
        </div>
      </a>
    </div>
  </div>
  <div class="block_open_positions__tab" data-tab="counsellors">
    <div class="careers_previews">
      <a href="/careers/therapist-helpline-and-service-support-team/" class="career_preview">
        <h3 class="career_preview__heading">Helpline Therapist – Helpline and Service Support Team</h3>
      </a>
    </div>
  </div>
</body></html>`;

const PIETA_DETAIL_HTML = `<html><body><div class="block_careers_detail">
  <div class="career_overview__info_row">
    <span class="career_overview__info_label">Location:</span>
    <span class="career_overview__info_value">Remote</span>
  </div>
  <div class="career_overview__info_row">
    <span class="career_overview__info_label">Position Type:</span>
    <span class="career_overview__info_value">24 hours per week</span>
  </div>
  <div class="career_overview__info_row">
    <span class="career_overview__info_label">Salary:</span>
    <span class="career_overview__info_value">€23.76 per hour</span>
  </div>
  <p><strong>Closing Date: 11th of November 2026</strong></p>
</div></body></html>`;

describe("parsePietaPage", () => {
  test("maps a career preview once even when category tabs repeat it", () => {
    const jobs = parsePietaPage(PIETA_PAGE_HTML, "https://www.pieta.ie/careers/");
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.id).toBe("pieta-therapist-helpline-and-service-support-team");
    expect(jobs[0]?.source).toBe("pieta");
    expect(jobs[0]?.url).toBe("https://www.pieta.ie/careers/therapist-helpline-and-service-support-team/");
    expect(jobs[0]?.locationRaw).toBe("Remote");
    expect(jobs[0]?.workMode).toBe("remote");
  });
});

describe("parsePietaDetail", () => {
  test("reads location, position type, salary and closing date", () => {
    const detail = parsePietaDetail(PIETA_DETAIL_HTML);
    expect(detail.locationRaw).toBe("Remote");
    expect(detail.positionType).toBe("24 hours per week");
    expect(detail.salary).toBe("€23.76 per hour");
    expect(detail.closingDate).toBe("2026-11-11T09:00:00.000Z");
  });

  test("returns empty values when detail fields are missing", () => {
    const detail = parsePietaDetail("<html><body><p>No details</p></body></html>");
    expect(detail.locationRaw).toBe("");
    expect(detail.salary).toBe("");
    expect(detail.closingDate).toBe("");
  });
});

describe("parsePietaClosingDate", () => {
  test("parses ordinal closing dates with an 'of'", () => {
    expect(parsePietaClosingDate("Closing Date: 11th of November 2026")).toBe("2026-11-11T09:00:00.000Z");
  });

  test("parses closing dates preceded by a time", () => {
    expect(parsePietaClosingDate("Closing Date: 5pm, 11th November 2026")).toBe("2026-11-11T09:00:00.000Z");
  });

  test("returns an empty string when no closing date is present", () => {
    expect(parsePietaClosingDate("Applications close soon")).toBe("");
  });
});

describe("fetchPietaListings", () => {
  test("enriches listings with detail page salary and closing date", async () => {
    const previousPostedDates = new Map([
      ["pieta-therapist-helpline-and-service-support-team", "2026-10-01T09:00:00.000Z"],
    ]);
    const jobs = await withMockedFetch(
      (url) => {
        if (url === "https://www.pieta.ie/careers/") {
          return new Response(PIETA_PAGE_HTML, { headers: { "content-type": "text/html" } });
        }
        return new Response(PIETA_DETAIL_HTML, { headers: { "content-type": "text/html" } });
      },
      () => fetchPietaListings("https://www.pieta.ie/careers/", previousPostedDates),
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.salary).toBe("€23.76 per hour");
    expect(jobs[0]?.closingDate).toBe("2026-11-11T09:00:00.000Z");
    expect(jobs[0]?.postedDate).toBe("2026-10-01T09:00:00.000Z");
  });
});

const AWARE_PAGE_HTML = `<html><head>
  <meta property="article:modified_time" content="2026-10-22T08:48:52+00:00" />
</head><body>
  <a class="elementor-cta" href="#SOLACE">
    <h3 class="elementor-cta__title">The Aware Counselling Service</h3>
  </a>
  <a class="elementor-cta" href="#TP">
    <h3 class="elementor-cta__title">Training Partner (TP)</h3>
    <div class="elementor-cta__description">Resilience Programme for Adults &amp; Life Skills for Schools Programmes</div>
  </a>
  <a class="elementor-cta" href="#MHP">
    <h3 class="elementor-cta__title">Mental Health Professional (MHP)</h3>
    <div class="elementor-cta__description">Family Support Programme &amp; Living Well With Bipolar Disorder Programme</div>
  </a>
</body></html>`;

describe("parseAwarePage", () => {
  test("maps the three expression-of-interest role cards", () => {
    const jobs = parseAwarePage(AWARE_PAGE_HTML, "https://www.aware.ie/get-involved/workwithus/");
    expect(jobs).toHaveLength(3);
    expect(jobs[0]?.id).toBe("aware-the-aware-counselling-service");
    expect(jobs[0]?.url).toBe("https://www.aware.ie/get-involved/workwithus/#SOLACE");
    expect(jobs[0]?.locationRaw).toBe("Dublin 4 or remote");
    expect(jobs[0]?.workMode).toBe("remote");
    expect(jobs[0]?.postedDate).toBe("2026-10-22T08:48:52.000Z");
    expect(jobs[1]?.locationRaw).toBe("Nationwide");
    expect(jobs[1]?.summary).toBe("Resilience Programme for Adults & Life Skills for Schools Programmes");
  });

  test("returns no jobs when the page has no role cards", () => {
    expect(parseAwarePage("<html><body></body></html>", "https://www.aware.ie/get-involved/workwithus/")).toHaveLength(0);
  });
});
