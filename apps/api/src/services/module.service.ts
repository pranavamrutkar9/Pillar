import { prisma } from "../db/client.js";
import { eventService } from "./event.service.js";
import { profileCacheService } from "./profileCache.service.js";

const noop = () => {};

export const moduleService = {
  async getModulesByProject(projectId: string) {
    return prisma.module.findMany({
      where: { projectId },
      orderBy: { createdAt: 'asc' },
    });
  },

  async getModuleById(moduleId: string, projectId: string) {
    const mod = await prisma.module.findUnique({
      where: { id: moduleId },
      include: {
        issues: {
          include: {
            assignee: { select: { id: true, username: true, avatarUrl: true } },
            status: true,
          }
        }
      }
    });

    if (!mod || mod.projectId !== projectId) {
      throw Object.assign(new Error("Module not found"), { name: "NotFoundError" });
    }

    return mod;
  },

  async createModule(projectId: string, actorId: string, data: { name: string; description?: string | null }) {
    const mod = await prisma.module.create({
      data: {
        projectId,
        name: data.name,
        description: data.description ?? null,
      }
    });

    await eventService.emit('module.created', { module: mod }, { projectId, actorId });

    return mod;
  },

  async updateModule(moduleId: string, projectId: string, actorId: string, data: { name?: string; description?: string | null }) {
    const existing = await prisma.module.findUnique({ where: { id: moduleId } });
    if (!existing || existing.projectId !== projectId) {
      throw Object.assign(new Error("Module not found"), { name: "NotFoundError" });
    }

    const mod = await prisma.module.update({
      where: { id: moduleId },
      data: {
        name: data.name,
        description: data.description,
      }
    });

    await eventService.emit('module.updated', { module: mod }, { projectId, actorId });
    return mod;
  },

  async deleteModule(moduleId: string, projectId: string, actorId: string) {
    const existing = await prisma.module.findUnique({ where: { id: moduleId } });
    if (!existing || existing.projectId !== projectId) {
      throw Object.assign(new Error("Module not found"), { name: "NotFoundError" });
    }

    await prisma.module.delete({ where: { id: moduleId } });
    await eventService.emit('module.deleted', { moduleId }, { projectId, actorId });
  },

  async getModuleProgress(moduleId: string, projectId: string) {
    const mod = await this.getModuleById(moduleId, projectId);
    
    const total = mod.issues.length;
    if (total === 0) return { total: 0, completed: 0, percentage: 0 };

    const completed = mod.issues.filter(issue => issue.status.isDone).length;
    const percentage = Math.round((completed / total) * 100);

    return { total, completed, percentage };
  },

  async assignOwner(
    moduleId: string,
    projectId: string,
    actorId: string,
    ownerId: string | null
  ) {
    const txResult = await prisma.$transaction(async (tx) => {
      const existing = await tx.module.findUnique({
        where: { id: moduleId },
        select: { id: true, projectId: true, name: true, description: true, ownerId: true },
      });

      if (!existing || existing.projectId !== projectId) {
        throw Object.assign(new Error("Module not found"), { name: "NotFoundError" });
      }

      if (existing.ownerId === ownerId) {
        return {
          module: existing,
          changed: false,
          previousOwnerId: existing.ownerId,
          historyId: null as string | null,
        };
      }

      const now = new Date();

      await tx.moduleOwnershipHistory.updateMany({
        where: { moduleId, revokedAt: null },
        data: { revokedAt: now },
      });

      const history = await tx.moduleOwnershipHistory.create({
        data: {
          moduleId,
          previousOwnerId: existing.ownerId,
          newOwnerId: ownerId,
          assignedBy: actorId,
          assignedAt: now,
        },
        select: { id: true },
      });

      const updated = await tx.module.update({
        where: { id: moduleId },
        data: { ownerId },
        select: { id: true, projectId: true, name: true, description: true, ownerId: true },
      });

      return {
        module: updated,
        changed: true,
        previousOwnerId: existing.ownerId,
        historyId: history.id,
      };
    }, { timeout: 15000 });

    if (txResult.changed && txResult.historyId) {
      await eventService.emit(
        'module.owner_assigned',
        { moduleId, historyId: txResult.historyId },
        { projectId, actorId }
      );
      void profileCacheService.invalidateUsers([txResult.previousOwnerId, ownerId]).catch(noop);
    }

    return txResult.module;
  }
};
