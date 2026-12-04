using System;
using System.Runtime.InteropServices;
using UnityEngine;

public static class OriginalVehicleGeometry {
#if UNITY_WEBGL && !UNITY_EDITOR
    [DllImport("__Internal")] static extern void FirPassMesh(int slot, string name, Vector3[] p,Vector3[] n,Vector2[] uv,Color[] rgb,
        int vertexCount,int normalCount,int uvCount,int colorCount,int[] indices,int indexCount,int[] parts,int groupCount);
#endif
    public static void Send(GameObject prefab) {
#if UNITY_WEBGL && !UNITY_EDITOR
        var meshes = prefab.GetComponentsInChildren<MeshFilter>(true);
        for(int slot=0;slot<meshes.Length;slot++){
            var mesh=meshes[slot].sharedMesh;
            var vertices=mesh.vertices;var normals=mesh.normals;var uvs=mesh.uv;var colors=mesh.colors;
            var parts=new int[mesh.subMeshCount];
            var indices=mesh.triangles;
            for(int j=0;j<parts.Length;j++)parts[j]=(int)mesh.GetIndexCount(j);
            FirPassMesh(slot, meshes[slot].name, vertices,normals,uvs,colors,vertices.Length,normals.Length,uvs.Length,colors.Length,indices,indices.Length,parts,parts.Length);
        }
#endif
    }
}