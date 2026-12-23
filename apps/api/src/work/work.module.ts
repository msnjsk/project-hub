import { Module } from "@nestjs/common";

import { MilestonesService } from "./milestones.service";
import { PhasesService } from "./phases.service";
import { RoadmapService } from "./roadmap.service";
import { TasksService } from "./tasks.service";
import { MilestonesController, PhasesController, ProjectWorkController, RoadmapController, TasksController } from "./work.controllers";

/** Phase 4: development phases, roadmap, tasks and milestones (PRD §3.5–3.8). */
@Module({
  controllers: [ProjectWorkController, PhasesController, MilestonesController, TasksController, RoadmapController],
  providers: [PhasesService, MilestonesService, TasksService, RoadmapService],
  exports: [TasksService, PhasesService, MilestonesService],
})
export class WorkModule {}
