import prisma from "../../../lib/prisma";
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authConfig } from "../auth/[...nextauth]";
import { UmpirePagePlayer } from "../../../types/umpirepage";
import { umpirePagePlayerSelect } from "../../../lib/prisma-selects";

const isCurrentUserAuthorized = async (tournamentId, req, res) => {
  const session = await getServerSession(req, res, authConfig);
  if (!session || !tournamentId) return false;

  const umpire = await prisma.umpire.findFirst({
    where: {
      userId: session.user.id,
      tournamentId: tournamentId
    }
  });
  return !!umpire;
};

const isDeleteAuthorized = async (assignmentId, req, res) => {
  const assignmentToDelete = await prisma.assignment.findUnique({
    where: {
      id: assignmentId
    },
    include: {
      ring: true
    }
  });
  if (!assignmentToDelete?.ring) return false;
  return isCurrentUserAuthorized(
    assignmentToDelete.ring.tournamentId,
    req,
    res
  );
};

const getAuthorizedRing = async (newAssignments, req, res) => {
  if (!Array.isArray(newAssignments) || newAssignments.length === 0)
    return null;

  const ringIds = Array.from(
    new Set<string>(newAssignments.map((a) => a.ringId))
  );
  if (ringIds.length !== 1 || !ringIds[0]) return null;

  const ring = await prisma.assignmentRing.findUnique({
    where: { id: ringIds[0] }
  });
  if (!ring || !(await isCurrentUserAuthorized(ring.tournamentId, req, res)))
    return null;

  const playerIds = Array.from(
    new Set<string>(newAssignments.flatMap((a) => [a.hunterId, a.targetId]))
  );
  const playersInTournament = await prisma.player.count({
    where: { id: { in: playerIds }, tournamentId: ring.tournamentId }
  });
  if (playersInTournament !== playerIds.length) return null;

  return ring;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method === "DELETE") {
    const assignmentId = req.body;
    if (!(await isDeleteAuthorized(assignmentId, req, res))) {
      console.log("Unauthorized assigment delete attempt!");
      return res.status(403).end();
    }
    const { ring: deletedFromRing } = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: { ring: true }
    });
    const deletedAssignment = await prisma.assignment.delete({
      where: {
        id: assignmentId
      }
    });

    // Poistetaan tyhjät ringit
    await prisma.assignmentRing.deleteMany({
      where: {
        tournamentId: deletedFromRing.tournamentId,
        assignments: {
          none: {}
        }
      }
    });

    const updatedPlayers = await prisma.player.findMany({
      where: { tournamentId: deletedFromRing.tournamentId },
      include: {
        user: true,
        targets: true,
        team: true
      }
    });
    res.json({ deletedAssignment, players: updatedPlayers });
  } else if (req.method === "POST") {
    const newAssignments = JSON.parse(req.body);
    const targetRing = await getAuthorizedRing(newAssignments, req, res);
    if (!targetRing) {
      console.log("Unauthorized assignment create attempt!");
      return res.status(403).end();
    }

    const savedAssignments = await prisma.assignment.createManyAndReturn({
      data: newAssignments
    });

    const updatedPlayers: UmpirePagePlayer[] = await prisma.player.findMany({
      where: { tournamentId: targetRing.tournamentId },
      select: umpirePagePlayerSelect
    });

    res.json({ savedAssignments, players: updatedPlayers });
  }
}
