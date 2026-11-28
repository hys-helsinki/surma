import prisma from "../../../lib/prisma";
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authConfig } from "../auth/[...nextauth]";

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

export default async function rings(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "POST") {
    const data = JSON.parse(req.body);
    // TODO make a dynamic route to supply tournament id as path parameter and move this before method check
    if (!(await isCurrentUserAuthorized(data.tournamentId, req, res))) {
      console.log("Unauthorized ring creation attempt!");
      return res.status(403).end();
    }

    if (!Array.isArray(data.assignments)) return res.status(400).end();
    const playerIds = Array.from(
      new Set<string>(data.assignments.flatMap((a) => [a.hunterId, a.targetId]))
    );
    const playersInTournament = await prisma.player.count({
      where: { id: { in: playerIds }, tournamentId: data.tournamentId }
    });
    if (playersInTournament !== playerIds.length) {
      return res.status(400).end();
    }

    const createdRing = await prisma.assignmentRing.create({
      data: {
        name: data.name,
        tournamentId: data.tournamentId,
        assignments: {
          createMany: {
            data: data.assignments
          }
        }
      },
      include: {
        assignments: true
      }
    });

    const updatedPlayers = await prisma.player.findMany({
      where: { tournamentId: data.tournamentId },
      include: {
        user: true,
        targets: true,
        team: true
      }
    });
    res.json({ createdRing, players: updatedPlayers });
  } else if (req.method === "DELETE") {
    const data = JSON.parse(req.body);
    if (!(await isCurrentUserAuthorized(data.tournamentId, req, res))) {
      console.log("Unauthorized ring delete attempt!");
      return res.status(403).end();
    }

    const ringToDelete = await prisma.assignmentRing.findFirst({
      where: { id: data.ringId, tournamentId: data.tournamentId }
    });
    if (!ringToDelete) return res.status(404).end();

    const deletedRing = await prisma.assignmentRing.delete({
      where: {
        id: data.ringId
      }
    });
    const updatedPlayers = await prisma.player.findMany({
      where: { tournamentId: data.tournamentId },
      include: {
        user: true,
        targets: true,
        team: true
      }
    });
    res.json({ deletedRing, players: updatedPlayers });
  }
}
