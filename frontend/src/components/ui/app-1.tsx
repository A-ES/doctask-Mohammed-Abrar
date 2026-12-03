"use client";

import { useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  BarChart3,
  ClipboardList,
  FileText,
  Folder,
  Users,
} from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Progress } from "@/components/ui/progress";
import { AppSidebar } from "@/components/navigation/AppSidebar";

import {
  app1Activity,
  app1Chart,
  app1ChartConfig,
  app1Projects,
} from "@/components/ui/app-1-utils/app-1-data";

const STATS = [
  {
    label: "Total projects",
    value: "24",
    hint: "+2 from last month",
    icon: FileText,
  },
  {
    label: "Active tasks",
    value: "127",
    hint: "+12 from yesterday",
    icon: ClipboardList,
  },
  { label: "Team members", value: "16", hint: "+1 new member", icon: Users },
  {
    label: "Completion rate",
    value: "87%",
    hint: "+5% from last week",
    icon: BarChart3,
  },
];

const STATUS_VARIANT = {
  "In progress": "default",
  "In review": "secondary",
  Planning: "outline",
} as const;

export function App1() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground select-none">
      <AppSidebar
        sidebarCollapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto subtle-scrollbar flex flex-col bg-background">
        {/* Top Header Bar matching Portfolios */}
        <header className="h-16 border-b border-border bg-background/80 backdrop-blur-md px-6 md:px-8 flex items-center justify-between shrink-0 sticky top-0 z-10">
          <div>
            <h1 className="text-lg md:text-xl font-bold text-foreground tracking-tight">
              Analytics & Stats
            </h1>
            <p className="text-xs text-muted-foreground hidden sm:block">
              Key operational metrics, task throughput, and team productivity across portfolios.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link to="/">
              <Button
                variant="outline"
                size="sm"
                className="text-xs border-primary/30 text-primary hover:bg-primary/10"
              >
                <Folder className="h-3.5 w-3.5 mr-1.5 text-primary" />
                View Portfolios
              </Button>
            </Link>
          </div>
        </header>

        {/* Dashboard Content matching exact padding and layout */}
        <div className="p-6 md:p-8 space-y-8 max-w-7xl w-full mx-auto">
          {/* Summary Metric Counters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {STATS.map((stat) => (
              <Card key={stat.label} className="border-border bg-card hover:border-border/80 transition shadow-sm">
                <CardContent className="p-4 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider block">
                      {stat.label}
                    </span>
                    <span className="text-2xl md:text-3xl font-bold text-foreground mt-1 block font-mono">
                      {stat.value}
                    </span>
                    <span className="text-[11px] text-muted-foreground mt-0.5 block">{stat.hint}</span>
                  </div>
                  <div className="h-10 w-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                    <stat.icon aria-hidden className="h-5 w-5" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Task Throughput Chart */}
          <Card className="border-border bg-card shadow-sm">
            <CardHeader className="p-6 pb-2">
              <CardTitle className="text-base font-bold text-foreground">Task throughput</CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Tasks opened against tasks completed over the last eight weeks
              </CardDescription>
            </CardHeader>
            <CardContent className="p-6 pt-2">
              <ChartContainer config={app1ChartConfig} className="h-64 w-full">
                <AreaChart
                  data={app1Chart}
                  margin={{ left: 4, right: 4, top: 8 }}
                  accessibilityLayer
                >
                  <defs>
                    <linearGradient
                      id="app1Completed"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="var(--color-completed)"
                        stopOpacity={0.25}
                      />
                      <stop
                        offset="100%"
                        stopColor="var(--color-completed)"
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border/40" />
                  <XAxis
                    dataKey="week"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                  />
                  <YAxis tickLine={false} axisLine={false} width={32} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <ChartLegend content={<ChartLegendContent />} />
                  <Area
                    dataKey="opened"
                    type="monotone"
                    stroke="var(--color-opened)"
                    strokeDasharray="4 4"
                    fill="none"
                    strokeWidth={2}
                  />
                  <Area
                    dataKey="completed"
                    type="monotone"
                    stroke="var(--color-completed)"
                    fill="url(#app1Completed)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ChartContainer>
            </CardContent>
          </Card>

          {/* Active Projects and Activity Grid */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="border-border bg-card shadow-sm">
              <CardHeader className="p-6 pb-4">
                <CardTitle className="text-base font-bold text-foreground">Active projects</CardTitle>
                <CardDescription className="text-xs text-muted-foreground">Your current project progress</CardDescription>
              </CardHeader>
              <CardContent className="p-6 pt-0 flex flex-col gap-5">
                {app1Projects.map((project) => (
                  <div key={project.id} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate text-sm font-semibold text-foreground">
                        {project.name}
                      </h3>
                      <Badge variant={STATUS_VARIANT[project.status]} className="text-xs">
                        {project.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {project.description}
                    </p>
                    <div className="flex items-center gap-3">
                      <Progress
                        value={project.progress}
                        aria-label={`${project.name} progress`}
                      />
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums font-mono">
                        {project.progress}%
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="flex items-center gap-1">
                        {project.team.map((member) => (
                          <Avatar key={member.name} className="size-6">
                            <AvatarImage
                              src={member.avatar}
                              alt={member.name}
                              className="object-[50%_15%]"
                            />
                            <AvatarFallback className="text-[10px]">
                              {member.initials}
                            </AvatarFallback>
                          </Avatar>
                        ))}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        Due {project.dueDate}
                      </span>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="border-border bg-card shadow-sm">
              <CardHeader className="p-6 pb-4">
                <CardTitle className="text-base font-bold text-foreground">Recent activity</CardTitle>
                <CardDescription className="text-xs text-muted-foreground">Latest updates from your team</CardDescription>
              </CardHeader>
              <CardContent className="p-6 pt-0">
                <ol className="flex flex-col gap-4">
                  {app1Activity.map((entry) => (
                    <li key={entry.id} className="flex items-start gap-3">
                      <Avatar className="size-8">
                        <AvatarImage
                          src={entry.person.avatar}
                          alt={entry.person.name}
                          className="object-[50%_15%]"
                        />
                        <AvatarFallback className="text-xs">
                          {entry.person.initials}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm leading-snug">
                          <span className="font-semibold text-foreground">
                            {entry.person.name}
                          </span>{" "}
                          <span className="text-muted-foreground">
                            {entry.action}
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {entry.time}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}

export default App1;
